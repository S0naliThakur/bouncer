// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {Test} from "forge-std/Test.sol";
import {EngineBlox} from "@bloxchain/contracts/core/lib/EngineBlox.sol";
import {SharedValidation} from "@bloxchain/contracts/core/lib/utils/SharedValidation.sol";
import {IGuardController} from "@bloxchain/contracts/core/execution/interface/IGuardController.sol";
import {IRuntimeRBAC} from "@bloxchain/contracts/core/access/interface/IRuntimeRBAC.sol";
import {GuardControllerDefinitions as GCD} from
    "@bloxchain/contracts/core/execution/lib/definitions/GuardControllerDefinitions.sol";

import {BouncerAccount} from "../../src/BouncerAccount.sol";
import {Settlement} from "../../src/Settlement.sol";
import {FamilySetup} from "../../src/FamilySetup.sol";
import {ISwapRouter02} from "../../src/interfaces/ISwapRouter02.sol";
import {BouncerPolicy} from "../../script/lib/BouncerPolicy.sol";

/// @notice A self-serve family: a fresh account configured only through `FamilySetup` steps, each signed by the
///         guardian and submitted by the broadcaster, the way the app does it. It must end up with the same
///         guarantees as the demo family: the allowlist is empty until the guardian adds someone, the agent can pay
///         only listed people, and nobody can approve their own request.
contract FamilySetupForkTest is Test {
    address constant MUSDC = 0x80Ec369Cae8D7f26ef1A9b2A3903E179bE0EAaaf;
    address constant MEURC = 0x1d46dEff7c136626b006E4A35CA6f0cF7E11A698;
    ISwapRouter02 constant ROUTER = ISwapRouter02(0x3bFA4769FB09eefC5a80d6E87c3B9C650f7Ae48E);
    uint256 constant TIMELOCK = 1 days;
    uint256 constant CONFIG_GAS = 30_000_000;
    uint256 constant EXEC_GAS = 1_000_000;
    uint256 constant ALLOWANCE = 10_000e6;

    FamilySetup setup;
    BouncerAccount account;
    Settlement settlement;

    address guardian;
    uint256 guardianPk;
    address broadcaster;
    uint256 broadcasterPk;
    address agent = makeAddr("agent");
    address approver;
    uint256 approverPk;
    address recovery = makeAddr("recovery");
    address grandma = makeAddr("grandma");
    address stranger = makeAddr("stranger");

    function setUp() public {
        string memory rpc = vm.envOr("SEPOLIA_RPC_URL", string(""));
        if (bytes(rpc).length == 0) vm.skip(true);
        // Latest block: the demo tokens and pool exist from block 12276755, and public RPCs serve only recent state.
        vm.createSelectFork(rpc);

        (guardian, guardianPk) = makeAddrAndKey("guardian");
        (broadcaster, broadcasterPk) = makeAddrAndKey("broadcaster");
        (approver, approverPk) = makeAddrAndKey("approver");

        setup = new FamilySetup();
        account = new BouncerAccount(guardian, broadcaster, recovery, TIMELOCK);
        Settlement.PairConfig[] memory pairs = new Settlement.PairConfig[](1);
        pairs[0] = Settlement.PairConfig({tokenIn: MUSDC, tokenOut: MEURC, fee: 500, maxInPerOut: 1.1016e18});
        settlement = new Settlement(address(account), ROUTER, pairs);
        deal(MUSDC, address(account), 1_000e6);

        for (uint256 i = 0; i < setup.SETUP_STEPS(); i++) {
            _apply(setup.setupStep(i, address(account), address(settlement), MUSDC, MEURC, agent, approver, ALLOWANCE));
        }
    }

    function test_setup_allowsSettlementToSpendOnlyTheBoundedAmount() public view {
        assertEq(_allowance(), ALLOWANCE);
    }

    function test_newFamily_paysNobodyUntilTheGuardianAddsThem() public {
        vm.expectRevert(
            abi.encodeWithSelector(
                SharedValidation.TargetNotWhitelisted.selector, grandma, EngineBlox.ATTACHED_PAYMENT_RECIPIENT_SELECTOR
            )
        );
        _request(keccak256("before"), grandma, 50e6);
    }

    function test_afterGuardianAddsGrandma_agentRequests_approverSigns_grandmaIsPaid() public {
        _apply(setup.addPayeeStep(address(account), grandma));

        uint256 txId = _request(keccak256("gift"), grandma, 50e6);
        EngineBlox.TxRecord memory rec = _approve(txId);

        assertEq(uint8(rec.status), uint8(EngineBlox.TxStatus.COMPLETED));
        assertEq(_balance(grandma), 50e6);
        assertTrue(settlement.paid(keccak256("gift")));
    }

    function test_afterAddingGrandma_strangerIsStillRefused() public {
        _apply(setup.addPayeeStep(address(account), grandma));
        vm.expectRevert(
            abi.encodeWithSelector(
                SharedValidation.TargetNotWhitelisted.selector, stranger, EngineBlox.ATTACHED_PAYMENT_RECIPIENT_SELECTOR
            )
        );
        _request(keccak256("scam"), stranger, 50e6);
    }

    function test_addPayeeStep_signedByAnyoneButTheGuardian_isRejected() public {
        FamilySetup.Step memory s = setup.addPayeeStep(address(account), stranger);
        (address impostor, uint256 impostorPk) = makeAddrAndKey("impostor");
        EngineBlox.MetaTransaction memory mt = _unsigned(s, impostor);
        mt.signature = _sign(impostorPk, mt.message);
        vm.prank(broadcaster);
        vm.expectRevert();
        account.guardConfigBatchRequestAndApprove(mt);
    }

    // ------------------------------------------------------------------ helpers: the app's flow

    /// @dev Builds the unsigned meta-transaction, has the guardian sign it, and submits it as the broadcaster.
    function _apply(FamilySetup.Step memory s) internal {
        EngineBlox.MetaTransaction memory mt = _unsigned(s, guardian);
        mt.signature = _sign(guardianPk, mt.message);
        vm.prank(broadcaster);
        uint256 txId;
        if (s.kind == FamilySetup.Kind.GuardBatch) txId = account.guardConfigBatchRequestAndApprove(mt);
        else if (s.kind == FamilySetup.Kind.RoleBatch) txId = account.roleConfigBatchRequestAndApprove(mt);
        else txId = account.requestAndApproveExecution(mt);
        vm.prank(guardian);
        assertEq(uint8(account.getTransaction(txId).status), uint8(EngineBlox.TxStatus.COMPLETED), "step completes");
    }

    function _unsigned(FamilySetup.Step memory s, address signer)
        internal
        view
        returns (EngineBlox.MetaTransaction memory)
    {
        EngineBlox.MetaTxParams memory mp = account.createMetaTxParams(
            address(account),
            s.handlerSelector,
            EngineBlox.TxAction.SIGN_META_REQUEST_AND_APPROVE,
            block.timestamp + 1 hours,
            0,
            signer
        );
        return account.generateUnsignedMetaTransactionForNew(
            signer, s.target, 0, CONFIG_GAS, s.operationType, s.executionSelector, s.params, mp
        );
    }

    function _request(bytes32 invoiceId, address recipient, uint256 amount) internal returns (uint256) {
        vm.prank(agent);
        return account.executeWithPayment(
            address(settlement),
            0,
            BouncerPolicy.settleSelector(),
            abi.encode(invoiceId, MUSDC, MUSDC, amount, uint256(0), bytes32(0)),
            EXEC_GAS,
            BouncerPolicy.SETTLE_OPERATION_TYPE,
            EngineBlox.PaymentDetails({
                recipient: recipient, nativeTokenAmount: 0, erc20TokenAddress: MUSDC, erc20TokenAmount: amount
            })
        );
    }

    function _approve(uint256 txId) internal returns (EngineBlox.TxRecord memory) {
        EngineBlox.MetaTxParams memory mp = account.createMetaTxParams(
            address(account),
            GCD.APPROVE_TIMELOCK_EXECUTION_META_SELECTOR,
            EngineBlox.TxAction.SIGN_META_APPROVE,
            block.timestamp + 1 hours,
            0,
            approver
        );
        EngineBlox.MetaTransaction memory mt = account.generateUnsignedMetaTransactionForExisting(txId, mp);
        mt.signature = _sign(approverPk, mt.message);
        vm.prank(broadcaster);
        account.approveTimeLockExecutionWithMetaTx(mt);
        vm.prank(guardian);
        return account.getTransaction(txId);
    }

    function _balance(address who) internal view returns (uint256) {
        (bool ok, bytes memory out) = MUSDC.staticcall(abi.encodeWithSignature("balanceOf(address)", who));
        require(ok);
        return abi.decode(out, (uint256));
    }

    function _allowance() internal view returns (uint256) {
        (bool ok, bytes memory out) =
            MUSDC.staticcall(abi.encodeWithSignature("allowance(address,address)", address(account), address(settlement)));
        require(ok);
        return abi.decode(out, (uint256));
    }

    function _sign(uint256 pk, bytes32 digest) internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, digest);
        return abi.encodePacked(r, s, v);
    }
}
