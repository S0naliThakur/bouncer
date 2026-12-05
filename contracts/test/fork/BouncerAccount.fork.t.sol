// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {Test} from "forge-std/Test.sol";
import {BouncerAccount} from "../../src/BouncerAccount.sol";
import {EngineBlox} from "@bloxchain/contracts/core/lib/EngineBlox.sol";
import {SharedValidation} from "@bloxchain/contracts/core/lib/utils/SharedValidation.sol";
import {IGuardController} from "@bloxchain/contracts/core/execution/interface/IGuardController.sol";
import {IRuntimeRBAC} from "@bloxchain/contracts/core/access/interface/IRuntimeRBAC.sol";
import {GuardControllerDefinitions as GCD} from
    "@bloxchain/contracts/core/execution/lib/definitions/GuardControllerDefinitions.sol";
import {RuntimeRBACDefinitions as RBD} from
    "@bloxchain/contracts/core/access/lib/definitions/RuntimeRBACDefinitions.sol";

import {Settlement} from "../../src/Settlement.sol";
import {MockStablecoin} from "../../src/MockStablecoin.sol";
import {ISwapRouter02} from "../../src/interfaces/ISwapRouter02.sol";
import {BouncerPolicy} from "../../script/lib/BouncerPolicy.sol";
import {DeployBouncer} from "../../script/DeployBouncer.s.sol";

/// @notice Uniswap QuoterV2 (Sepolia 0xEd1f6473345F45b75F8179591dd5bA1888cf2FB3; selector 0xbd21704a checked).
interface IQuoterV2 {
    struct QuoteExactOutputSingleParams {
        address tokenIn;
        address tokenOut;
        uint256 amount;
        uint24 fee;
        uint160 sqrtPriceLimitX96;
    }

    function quoteExactOutputSingle(QuoteExactOutputSingleParams memory params)
        external
        returns (uint256 amountIn, uint160 sqrtPriceX96After, uint32 initializedTicksCrossed, uint256 gasEstimate);
}

/// @notice Runs the real deploy script (`DeployBouncer.deploy`) on a Sepolia fork, against the official Bloxchain
///         libraries and Uniswap v3, then exercises it: allowed payments (same token and converted), the red-lane
///         refusal, the swap loss bound, the closed allowance, and every forbidden role combination.
/// @dev Needs `SEPOLIA_RPC_URL`. Skipped (not failed) when it is unset, so unit-only CI stays green.
contract BouncerAccountForkTest is Test {
    IQuoterV2 constant QUOTER = IQuoterV2(0xEd1f6473345F45b75F8179591dd5bA1888cf2FB3);
    uint256 constant TIMELOCK = 1 days;
    uint256 constant EXEC_GAS = 1_000_000;
    uint256 constant FORK_BLOCK = 12_276_622;

    BouncerAccount account;
    Settlement settlement;
    MockStablecoin usdc;
    MockStablecoin eurc;
    DeployBouncer deployer;
    uint256 treasuryStart;

    address owner;
    uint256 ownerPk;
    address broadcaster;
    uint256 broadcasterPk;
    address agent;
    uint256 agentPk;
    address approver;
    uint256 approverPk;
    address recovery = makeAddr("recovery");
    address payee = makeAddr("payee");
    address stranger = makeAddr("stranger");

    function setUp() public {
        string memory rpc = vm.envOr("SEPOLIA_RPC_URL", string(""));
        if (bytes(rpc).length == 0) vm.skip(true);
        // Pinned block: deterministic, and Foundry caches the fork state between runs.
        vm.createSelectFork(rpc, FORK_BLOCK);

        (owner, ownerPk) = makeAddrAndKey("owner");
        (broadcaster, broadcasterPk) = makeAddrAndKey("broadcaster");
        (agent, agentPk) = makeAddrAndKey("agent");
        (approver, approverPk) = makeAddrAndKey("approver");

        address[] memory payees = new address[](1);
        payees[0] = payee;
        deployer = new DeployBouncer();
        DeployBouncer.Deployment memory d = deployer.deploy(
            DeployBouncer.Config({
                ownerPk: ownerPk,
                broadcasterPk: broadcasterPk,
                agent: agent,
                approver: approver,
                recovery: recovery,
                payees: payees
            })
        );
        account = BouncerAccount(payable(d.account));
        settlement = Settlement(d.settlement);
        usdc = MockStablecoin(d.usdc);
        eurc = MockStablecoin(d.eurc);
        treasuryStart = usdc.balanceOf(address(account));
    }

    // ------------------------------------------------------------------ the allowed payment (green lane)

    function test_agentRequest_autoApproverSigns_broadcasterSubmits_paysPayee() public {
        bytes32 invoiceId = keccak256("inv-1");
        uint256 txId = _request(agent, invoiceId, payee, 100e6);

        EngineBlox.TxRecord memory rec = _approveWithMeta(approverPk, approver, txId);

        assertEq(uint8(rec.status), uint8(EngineBlox.TxStatus.COMPLETED), "inner execution must complete");
        assertEq(usdc.balanceOf(payee), 100e6, "payee paid by the attached payment");
        assertEq(usdc.balanceOf(address(account)), treasuryStart - 100e6);
        assertTrue(settlement.paid(invoiceId));
    }

    function test_ownerCanApproveWithSignature_amberLane() public {
        uint256 txId = _request(agent, keccak256("inv-amber"), payee, 250e6);
        EngineBlox.TxRecord memory rec = _approveWithMeta(ownerPk, owner, txId);
        assertEq(uint8(rec.status), uint8(EngineBlox.TxStatus.COMPLETED));
        assertEq(usdc.balanceOf(payee), 250e6);
    }

    // ------------------------------------------------------------------ converted payment (Uniswap v3)

    function test_payeePrefersEurc_convertedThroughPool_paysExactAmount() public {
        uint256 eurcOut = 100e6;
        uint256 quoted = _quoteUsdcForEurc(eurcOut);
        uint256 maxIn = quoted + quoted / 200; // +0.5% slippage, the app's setting

        EngineBlox.TxRecord memory rec = _approveWithMeta(approverPk, approver, _requestConverted("inv-fx", eurcOut, maxIn));

        assertEq(uint8(rec.status), uint8(EngineBlox.TxStatus.COMPLETED), "converted payment completes");
        assertEq(eurc.balanceOf(payee), eurcOut, "payee receives exactly the preferred token amount");
        assertEq(usdc.balanceOf(address(account)), treasuryStart - quoted, "account spends only the quoted input");
        assertEq(eurc.balanceOf(address(account)), 0, "converted output fully paid out");
        assertEq(usdc.balanceOf(address(settlement)), 0, "nothing left behind in Settlement");
        assertApproxEqRel(quoted, 108e6, 0.01e18, "pool priced at 1 EUR = 1.08 USD");
    }

    function test_conversion_aboveLossBound_failsAndPaysNothing() public {
        uint256 eurcOut = 100e6;
        uint256 maxIn = (eurcOut * deployer.MAX_USDC_PER_EURC()) / 1e18 + 1; // one unit past the R1 bound

        EngineBlox.TxRecord memory rec = _approveWithMeta(approverPk, approver, _requestConverted("inv-greedy", eurcOut, maxIn));

        assertEq(uint8(rec.status), uint8(EngineBlox.TxStatus.FAILED), "Settlement refuses the loss");
        assertEq(
            rec.resultHash,
            keccak256(abi.encodeWithSelector(Settlement.MaxInAboveBound.selector, maxIn, maxIn - 1)),
            "failed because of the R1 bound"
        );
        assertEq(eurc.balanceOf(payee), 0);
        assertEq(usdc.balanceOf(address(account)), treasuryStart);
    }

    function test_settlementAllowance_isBoundedAndCannotBeRaised() public {
        assertEq(usdc.allowance(address(account), address(settlement)), deployer.SETTLEMENT_ALLOWANCE());

        // R10: after deployment `approve` has no allowed target, so even the owner cannot raise the allowance
        // without first re-opening it through a separate, visible configuration change.
        EngineBlox.MetaTxParams memory mp = account.createMetaTxParams(
            address(account),
            GCD.REQUEST_AND_APPROVE_EXECUTION_SELECTOR,
            EngineBlox.TxAction.SIGN_META_REQUEST_AND_APPROVE,
            block.timestamp + 1 hours,
            0,
            owner
        );
        EngineBlox.MetaTransaction memory mt = account.generateUnsignedMetaTransactionForNew(
            owner,
            address(usdc),
            0,
            EXEC_GAS,
            BouncerPolicy.APPROVE_OPERATION_TYPE,
            BouncerPolicy.APPROVE_SELECTOR,
            abi.encode(stranger, type(uint256).max),
            mp
        );
        mt.signature = _sign(ownerPk, mt.message);
        vm.prank(broadcaster);
        vm.expectRevert(
            abi.encodeWithSelector(SharedValidation.TargetNotWhitelisted.selector, address(usdc), BouncerPolicy.APPROVE_SELECTOR)
        );
        account.requestAndApproveExecution(mt);
    }

    // ------------------------------------------------------------------ the red lane

    function test_request_toUnlistedRecipient_revertsOnChain() public {
        vm.expectRevert(
            abi.encodeWithSelector(
                SharedValidation.TargetNotWhitelisted.selector, stranger, EngineBlox.ATTACHED_PAYMENT_RECIPIENT_SELECTOR
            )
        );
        _request(agent, keccak256("inv-fraud"), stranger, 100e6);
    }

    // ------------------------------------------------------------------ S8: nobody acts alone

    function test_agentCannotSignApproval() public {
        uint256 txId = _request(agent, keccak256("inv-2"), payee, 1e6);
        EngineBlox.MetaTransaction memory mt = _signedApproval(agentPk, agent, txId);
        vm.prank(broadcaster);
        vm.expectRevert(abi.encodeWithSelector(SharedValidation.SignerNotAuthorized.selector, agent));
        account.approveTimeLockExecutionWithMetaTx(mt);
    }

    function test_broadcasterCannotSignApproval() public {
        uint256 txId = _request(agent, keccak256("inv-3"), payee, 1e6);
        EngineBlox.MetaTransaction memory mt = _signedApproval(broadcasterPk, broadcaster, txId);
        vm.prank(broadcaster);
        vm.expectRevert(abi.encodeWithSelector(SharedValidation.SignerNotAuthorized.selector, broadcaster));
        account.approveTimeLockExecutionWithMetaTx(mt);
    }

    function test_approverSignatureCannotBeSubmittedByAgent() public {
        uint256 txId = _request(agent, keccak256("inv-4"), payee, 1e6);
        EngineBlox.MetaTransaction memory mt = _signedApproval(approverPk, approver, txId);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(SharedValidation.NoPermission.selector, agent));
        account.approveTimeLockExecutionWithMetaTx(mt);
    }

    function test_approverCannotRequest() public {
        vm.expectRevert(abi.encodeWithSelector(SharedValidation.NoPermission.selector, approver));
        _request(approver, keccak256("inv-5"), payee, 1e6);
    }

    function test_agentCannotCallTokenTransferDirectly() public {
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(SharedValidation.NoPermission.selector, agent));
        account.executeWithTimeLock(
            address(usdc),
            0,
            EngineBlox.ERC20_TRANSFER_SELECTOR,
            abi.encode(stranger, 100e6),
            EXEC_GAS,
            keccak256("ERC20_TRANSFER")
        );
    }

    function test_agentCannotDirectlyApproveAfterTimelock() public {
        uint256 txId = _request(agent, keccak256("inv-6"), payee, 1e6);
        vm.warp(block.timestamp + TIMELOCK + 1);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(SharedValidation.NoPermission.selector, agent));
        account.approveTimeLockExecution(txId);
    }

    function test_nobodyCanRequestAndApproveSettleInOneSignature() public {
        // OWNER holds request-and-approve on the generic handler by default, but the `settle` schema does not support
        // that action, so no role can hold it for `settle`: even the broadcaster's submission is refused.
        EngineBlox.MetaTxParams memory mp = account.createMetaTxParams(
            address(account),
            GCD.REQUEST_AND_APPROVE_EXECUTION_SELECTOR,
            EngineBlox.TxAction.SIGN_META_REQUEST_AND_APPROVE,
            block.timestamp + 1 hours,
            0,
            owner
        );
        EngineBlox.MetaTransaction memory mt = account.generateUnsignedMetaTransactionForNew(
            owner,
            address(settlement),
            0,
            EXEC_GAS,
            BouncerPolicy.SETTLE_OPERATION_TYPE,
            BouncerPolicy.settleSelector(),
            _settleParams(keccak256("inv-7"), 1e6),
            mp
        );
        mt.signature = _sign(ownerPk, mt.message);
        vm.prank(broadcaster);
        vm.expectRevert(abi.encodeWithSelector(SharedValidation.NoPermission.selector, broadcaster));
        account.requestAndApproveExecution(mt);
    }

    // ------------------------------------------------------------------ idempotency

    function test_sameInvoiceTwice_secondExecutionFails_noDoublePay() public {
        bytes32 invoiceId = keccak256("inv-dup");
        _approveWithMeta(approverPk, approver, _request(agent, invoiceId, payee, 10e6));

        uint256 txId2 = _request(agent, invoiceId, payee, 10e6);
        EngineBlox.TxRecord memory rec = _approveWithMeta(approverPk, approver, txId2);

        assertEq(uint8(rec.status), uint8(EngineBlox.TxStatus.FAILED), "mined, but the inner call failed");
        assertEq(
            rec.resultHash,
            keccak256(abi.encodeWithSelector(Settlement.AlreadyPaid.selector, invoiceId)),
            "failed because the invoice was already paid"
        );
        assertEq(usdc.balanceOf(payee), 10e6, "paid exactly once");
    }

    // ------------------------------------------------------------------ helpers

    function _requestConverted(bytes32 invoiceId, uint256 amountOut, uint256 maxIn) internal returns (uint256 txId) {
        vm.prank(agent);
        txId = account.executeWithPayment(
            address(settlement),
            0,
            BouncerPolicy.settleSelector(),
            abi.encode(invoiceId, address(usdc), address(eurc), amountOut, maxIn, bytes32(0)),
            EXEC_GAS,
            BouncerPolicy.SETTLE_OPERATION_TYPE,
            EngineBlox.PaymentDetails({
                recipient: payee, nativeTokenAmount: 0, erc20TokenAddress: address(eurc), erc20TokenAmount: amountOut
            })
        );
    }

    function _quoteUsdcForEurc(uint256 eurcOut) internal returns (uint256 usdcIn) {
        (usdcIn,,,) = QUOTER.quoteExactOutputSingle(
            IQuoterV2.QuoteExactOutputSingleParams({
                tokenIn: address(usdc), tokenOut: address(eurc), amount: eurcOut, fee: deployer.POOL_FEE(), sqrtPriceLimitX96: 0
            })
        );
    }

    function _settleParams(bytes32 invoiceId, uint256 amount) internal view returns (bytes memory) {
        return abi.encode(invoiceId, address(usdc), address(usdc), amount, uint256(0), bytes32(0));
    }

    function _request(address requester, bytes32 invoiceId, address recipient, uint256 amount)
        internal
        returns (uint256 txId)
    {
        vm.prank(requester);
        txId = account.executeWithPayment(
            address(settlement),
            0,
            BouncerPolicy.settleSelector(),
            _settleParams(invoiceId, amount),
            EXEC_GAS,
            BouncerPolicy.SETTLE_OPERATION_TYPE,
            EngineBlox.PaymentDetails({
                recipient: recipient, nativeTokenAmount: 0, erc20TokenAddress: address(usdc), erc20TokenAmount: amount
            })
        );
    }

    function _signedApproval(uint256 pk, address signer, uint256 txId)
        internal
        view
        returns (EngineBlox.MetaTransaction memory mt)
    {
        EngineBlox.MetaTxParams memory mp = account.createMetaTxParams(
            address(account),
            GCD.APPROVE_TIMELOCK_EXECUTION_META_SELECTOR,
            EngineBlox.TxAction.SIGN_META_APPROVE,
            block.timestamp + 1 hours,
            0,
            signer
        );
        mt = account.generateUnsignedMetaTransactionForExisting(txId, mp);
        mt.signature = _sign(pk, mt.message);
    }

    function _approveWithMeta(uint256 pk, address signer, uint256 txId)
        internal
        returns (EngineBlox.TxRecord memory)
    {
        EngineBlox.MetaTransaction memory mt = _signedApproval(pk, signer, txId);
        vm.prank(broadcaster);
        account.approveTimeLockExecutionWithMetaTx(mt);
        return _record(txId);
    }

    /// @dev `getTransaction` is permission-gated: only role holders may read records, so read as the owner.
    function _record(uint256 txId) internal returns (EngineBlox.TxRecord memory) {
        vm.prank(owner);
        return account.getTransaction(txId);
    }

    function _sign(uint256 pk, bytes32 digest) internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, digest);
        return abi.encodePacked(r, s, v);
    }
}
