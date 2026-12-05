// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {Script, console2} from "forge-std/Script.sol";
import {stdJson} from "forge-std/StdJson.sol";
import {EngineBlox} from "@bloxchain/contracts/core/lib/EngineBlox.sol";
import {GuardControllerDefinitions as GCD} from
    "@bloxchain/contracts/core/execution/lib/definitions/GuardControllerDefinitions.sol";

import {BouncerAccount} from "../src/BouncerAccount.sol";
import {BouncerPolicy} from "./lib/BouncerPolicy.sol";

/// @title SmokePayment
/// @notice End-to-end check of a deployed Bouncer on Sepolia, through the green lane:
///         the agent requests a same-token payment to a listed payee, the auto-approver signs the approval,
///         and the broadcaster submits it. Reads addresses from deployments/sepolia.json.
/// @dev Two runs, because the approval signature covers the stored request record (including its release time),
///      which only exists once the request is mined; a signature made from a simulated record is rejected with
///      `MetaTxRecordMismatchStoredTx`. The app does the same: it reads the mined record before signing.
///      1. `--sig "request()"`  env SMOKE_PAYEE, SMOKE_AMOUNT (6 decimals), SMOKE_INVOICE (hashed into the id)
///      2. `--sig "approve(uint256)" <txId>`
///      Run with scripts/with-env.sh ... --rpc-url $SEPOLIA_RPC_URL --broadcast
contract SmokePayment is Script {
    using stdJson for string;

    uint256 public constant EXEC_GAS = 1_000_000;

    function request() external returns (uint256 txId) {
        (BouncerAccount account, address settlement, address usdc) = _deployment();
        address payee = vm.envAddress("SMOKE_PAYEE");
        uint256 amount = vm.envUint("SMOKE_AMOUNT");
        bytes32 invoiceId = keccak256(bytes(vm.envString("SMOKE_INVOICE")));

        vm.broadcast(vm.envUint("AGENT_PRIVATE_KEY"));
        txId = account.executeWithPayment(
            settlement,
            0,
            BouncerPolicy.settleSelector(),
            abi.encode(invoiceId, usdc, usdc, amount, uint256(0), bytes32(0)),
            EXEC_GAS,
            BouncerPolicy.SETTLE_OPERATION_TYPE,
            EngineBlox.PaymentDetails({
                recipient: payee, nativeTokenAmount: 0, erc20TokenAddress: usdc, erc20TokenAmount: amount
            })
        );
        console2.log("requested txId", txId);
    }

    function approve(uint256 txId) external {
        (BouncerAccount account,,) = _deployment();
        uint256 policyPk = vm.envUint("POLICY_PRIVATE_KEY");
        address policy = vm.addr(policyPk);

        EngineBlox.MetaTxParams memory mp = account.createMetaTxParams(
            address(account),
            GCD.APPROVE_TIMELOCK_EXECUTION_META_SELECTOR,
            EngineBlox.TxAction.SIGN_META_APPROVE,
            block.timestamp + 1 hours,
            0,
            policy
        );
        EngineBlox.MetaTransaction memory mt = account.generateUnsignedMetaTransactionForExisting(txId, mp);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(policyPk, mt.message);
        mt.signature = abi.encodePacked(r, s, v);

        vm.broadcast(vm.envUint("BROADCASTER_PRIVATE_KEY"));
        account.approveTimeLockExecutionWithMetaTx(mt);

        vm.prank(policy);
        EngineBlox.TxStatus status = account.getTransaction(txId).status;
        console2.log("status (5 = COMPLETED)", uint8(status));
        require(status == EngineBlox.TxStatus.COMPLETED, "payment did not complete");
    }

    function _deployment() internal view returns (BouncerAccount account, address settlement, address usdc) {
        string memory json = vm.readFile(string.concat(vm.projectRoot(), "/../deployments/sepolia.json"));
        account = BouncerAccount(payable(json.readAddress(".bouncerAccount")));
        settlement = json.readAddress(".settlement");
        usdc = json.readAddress(".mUSDC");
    }
}
