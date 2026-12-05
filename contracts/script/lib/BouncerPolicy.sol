// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {EngineBlox} from "@bloxchain/contracts/core/lib/EngineBlox.sol";
import {IGuardController} from "@bloxchain/contracts/core/execution/interface/IGuardController.sol";
import {IRuntimeRBAC} from "@bloxchain/contracts/core/access/interface/IRuntimeRBAC.sol";
import {GuardControllerDefinitions} from
    "@bloxchain/contracts/core/execution/lib/definitions/GuardControllerDefinitions.sol";
import {Settlement} from "../../src/Settlement.sol";

/// @title BouncerPolicy
/// @notice The single source of truth for how a Bouncer governed account is configured: which function the
///         agent may call, who may pay whom, and which role may do which step. The fork tests and the Sepolia
///         setup script both build their configuration batches from here, so what is tested is what is deployed.
/// @dev Permission matrix. Nobody can request AND approve a payment alone:
///      - AP_AGENT       requests `settle` through `executeWithPayment`. Nothing else.
///      - AUTO_APPROVER  signs meta-approvals and meta-cancels for `settle`. Cannot request or submit.
///      - BROADCASTER    submits signed meta-approvals and meta-cancels for `settle`. Cannot sign them.
///      - OWNER          signs approvals and cancels (the human, "amber" lane) and can approve after the time-lock.
///      The `settle` schema itself omits the request-and-approve actions, so no future grant can enable them.
///      No role receives `transfer(address,uint256)` or the native-transfer selector: the agent can move funds
///      only as an attached payment, whose recipient Bloxchain checks against the payee allowlist.
library BouncerPolicy {
    string internal constant SETTLE_SIGNATURE = "settle(bytes32,address,address,uint256,uint256,bytes32)";
    string internal constant SETTLE_OPERATION = "BOUNCER_SETTLE";
    bytes32 internal constant SETTLE_OPERATION_TYPE = keccak256(bytes(SETTLE_OPERATION));

    string internal constant AGENT_ROLE_NAME = "AP_AGENT";
    string internal constant APPROVER_ROLE_NAME = "AUTO_APPROVER";
    bytes32 internal constant AGENT_ROLE = keccak256(bytes(AGENT_ROLE_NAME));
    bytes32 internal constant APPROVER_ROLE = keccak256(bytes(APPROVER_ROLE_NAME));

    string internal constant APPROVE_SIGNATURE = "approve(address,uint256)";
    string internal constant APPROVE_OPERATION = "BOUNCER_ALLOWANCE";
    bytes32 internal constant APPROVE_OPERATION_TYPE = keccak256(bytes(APPROVE_OPERATION));
    bytes4 internal constant APPROVE_SELECTOR = bytes4(keccak256(bytes(APPROVE_SIGNATURE)));

    bytes32 internal constant OWNER_ROLE = keccak256(bytes("OWNER_ROLE"));
    bytes32 internal constant BROADCASTER_ROLE = keccak256(bytes("BROADCASTER_ROLE"));

    function settleSelector() internal pure returns (bytes4) {
        return Settlement.settle.selector;
    }

    /// @notice Actions the `settle` schema supports. Request-and-approve is deliberately absent.
    function settleSupportedActions() internal pure returns (EngineBlox.TxAction[] memory a) {
        a = new EngineBlox.TxAction[](7);
        a[0] = EngineBlox.TxAction.EXECUTE_TIME_DELAY_REQUEST;
        a[1] = EngineBlox.TxAction.EXECUTE_TIME_DELAY_APPROVE;
        a[2] = EngineBlox.TxAction.EXECUTE_TIME_DELAY_CANCEL;
        a[3] = EngineBlox.TxAction.SIGN_META_APPROVE;
        a[4] = EngineBlox.TxAction.SIGN_META_CANCEL;
        a[5] = EngineBlox.TxAction.EXECUTE_META_APPROVE;
        a[6] = EngineBlox.TxAction.EXECUTE_META_CANCEL;
    }

    /// @notice Guard batch: register `settle`, and allowlist the settlement contract, payment tokens and payees.
    function guardActions(address settlement, address[] memory tokens, address[] memory payees)
        internal
        pure
        returns (IGuardController.GuardConfigAction[] memory actions)
    {
        actions = new IGuardController.GuardConfigAction[](2 + tokens.length + payees.length);
        uint256 i;
        actions[i++] = IGuardController.GuardConfigAction({
            actionType: IGuardController.GuardConfigActionType.REGISTER_FUNCTION,
            data: abi.encode(SETTLE_SIGNATURE, SETTLE_OPERATION, settleSupportedActions())
        });
        actions[i++] = _whitelist(settleSelector(), settlement);
        for (uint256 t = 0; t < tokens.length; ++t) {
            actions[i++] = _whitelist(EngineBlox.ERC20_TRANSFER_SELECTOR, tokens[t]);
        }
        for (uint256 p = 0; p < payees.length; ++p) {
            actions[i++] = _whitelist(EngineBlox.ATTACHED_PAYMENT_RECIPIENT_SELECTOR, payees[p]);
        }
    }

    /// @notice Guard batch that allowlists one more payee (used when a guest is added).
    function addPayeeActions(address payee) internal pure returns (IGuardController.GuardConfigAction[] memory a) {
        a = new IGuardController.GuardConfigAction[](1);
        a[0] = _whitelist(EngineBlox.ATTACHED_PAYMENT_RECIPIENT_SELECTOR, payee);
    }

    // ------------------------------------------------------------- one-time allowance for Settlement
    //
    // Settlement pulls `tokenIn` from the account when it converts, so the account must approve it once. That
    // approval is itself a governed call: OWNER signs, BROADCASTER submits, and only `spendToken` is a valid target.
    // Right after it runs, `allowanceCloseActions` removes the target again, so no role can approve a spender later.

    /// @notice Guard batch: register `approve` (request-and-approve only) and allow it on `spendToken` alone.
    function allowanceOpenGuardActions(address spendToken)
        internal
        pure
        returns (IGuardController.GuardConfigAction[] memory a)
    {
        EngineBlox.TxAction[] memory supported = _bits2(
            EngineBlox.TxAction.SIGN_META_REQUEST_AND_APPROVE, EngineBlox.TxAction.EXECUTE_META_REQUEST_AND_APPROVE
        );
        a = new IGuardController.GuardConfigAction[](2);
        a[0] = IGuardController.GuardConfigAction({
            actionType: IGuardController.GuardConfigActionType.REGISTER_FUNCTION,
            data: abi.encode(APPROVE_SIGNATURE, APPROVE_OPERATION, supported)
        });
        a[1] = _whitelist(APPROVE_SELECTOR, spendToken);
    }

    /// @notice Role batch: OWNER may sign, BROADCASTER may submit, an `approve`. No other role.
    function allowanceRoleActions() internal pure returns (IRuntimeRBAC.RoleConfigAction[] memory a) {
        a = new IRuntimeRBAC.RoleConfigAction[](2);
        a[0] = _grant(OWNER_ROLE, APPROVE_SELECTOR, _bits1(EngineBlox.TxAction.SIGN_META_REQUEST_AND_APPROVE));
        a[1] = _grant(BROADCASTER_ROLE, APPROVE_SELECTOR, _bits1(EngineBlox.TxAction.EXECUTE_META_REQUEST_AND_APPROVE));
    }

    /// @notice Guard batch: remove `spendToken` from the `approve` allowlist (empty list = deny all).
    function allowanceCloseGuardActions(address spendToken)
        internal
        pure
        returns (IGuardController.GuardConfigAction[] memory a)
    {
        a = new IGuardController.GuardConfigAction[](1);
        a[0] = IGuardController.GuardConfigAction({
            actionType: IGuardController.GuardConfigActionType.REMOVE_TARGET_FROM_WHITELIST,
            data: abi.encode(APPROVE_SELECTOR, spendToken)
        });
    }

    /// @notice Role batch: create the agent and auto-approver roles and grant each role exactly its steps.
    function roleActions(address agent, address approver)
        internal
        pure
        returns (IRuntimeRBAC.RoleConfigAction[] memory a)
    {
        bytes4 settle = settleSelector();
        a = new IRuntimeRBAC.RoleConfigAction[](11);
        uint256 i;

        // AP_AGENT: request `settle` with an attached payment.
        a[i++] = _createRole(AGENT_ROLE_NAME, 1);
        a[i++] = _addWallet(AGENT_ROLE, agent);
        a[i++] = _grant(
            AGENT_ROLE,
            GuardControllerDefinitions.EXECUTE_WITH_PAYMENT_SELECTOR,
            _bits1(EngineBlox.TxAction.EXECUTE_TIME_DELAY_REQUEST)
        );
        a[i++] = _grant(AGENT_ROLE, settle, _bits1(EngineBlox.TxAction.EXECUTE_TIME_DELAY_REQUEST));

        // AUTO_APPROVER: sign meta-approvals and meta-cancels.
        a[i++] = _createRole(APPROVER_ROLE_NAME, 1);
        a[i++] = _addWallet(APPROVER_ROLE, approver);
        a[i++] = _grant(
            APPROVER_ROLE,
            GuardControllerDefinitions.APPROVE_TIMELOCK_EXECUTION_META_SELECTOR,
            _bits1(EngineBlox.TxAction.SIGN_META_APPROVE)
        );
        a[i++] = _grant(
            APPROVER_ROLE,
            GuardControllerDefinitions.CANCEL_TIMELOCK_EXECUTION_META_SELECTOR,
            _bits1(EngineBlox.TxAction.SIGN_META_CANCEL)
        );
        a[i++] = _grant(
            APPROVER_ROLE, settle, _bits2(EngineBlox.TxAction.SIGN_META_APPROVE, EngineBlox.TxAction.SIGN_META_CANCEL)
        );

        // OWNER (protected role, existing wallet): human approvals and cancels for `settle`.
        EngineBlox.TxAction[] memory ownerActions = new EngineBlox.TxAction[](4);
        ownerActions[0] = EngineBlox.TxAction.EXECUTE_TIME_DELAY_APPROVE;
        ownerActions[1] = EngineBlox.TxAction.EXECUTE_TIME_DELAY_CANCEL;
        ownerActions[2] = EngineBlox.TxAction.SIGN_META_APPROVE;
        ownerActions[3] = EngineBlox.TxAction.SIGN_META_CANCEL;
        a[i++] = _grant(OWNER_ROLE, settle, ownerActions);

        // BROADCASTER (protected role, existing wallet): submit signed approvals and cancels for `settle`.
        a[i++] = _grant(
            BROADCASTER_ROLE,
            settle,
            _bits2(EngineBlox.TxAction.EXECUTE_META_APPROVE, EngineBlox.TxAction.EXECUTE_META_CANCEL)
        );
    }

    // ---------------------------------------------------------------- helpers

    function _whitelist(bytes4 selector, address target)
        private
        pure
        returns (IGuardController.GuardConfigAction memory)
    {
        return IGuardController.GuardConfigAction({
            actionType: IGuardController.GuardConfigActionType.ADD_TARGET_TO_WHITELIST,
            data: abi.encode(selector, target)
        });
    }

    function _createRole(string memory name, uint256 maxWallets)
        private
        pure
        returns (IRuntimeRBAC.RoleConfigAction memory)
    {
        return IRuntimeRBAC.RoleConfigAction({
            actionType: IRuntimeRBAC.RoleConfigActionType.CREATE_ROLE, data: abi.encode(name, maxWallets)
        });
    }

    function _addWallet(bytes32 role, address wallet) private pure returns (IRuntimeRBAC.RoleConfigAction memory) {
        return IRuntimeRBAC.RoleConfigAction({
            actionType: IRuntimeRBAC.RoleConfigActionType.ADD_WALLET, data: abi.encode(role, wallet)
        });
    }

    /// @dev `handlerForSelectors = [selector]` (a self-reference) marks the grant as applying to the function
    ///      itself, matching how Bloxchain's own definitions grant handler and execution selectors.
    function _grant(bytes32 role, bytes4 selector, EngineBlox.TxAction[] memory actions)
        private
        pure
        returns (IRuntimeRBAC.RoleConfigAction memory)
    {
        bytes4[] memory handlers = new bytes4[](1);
        handlers[0] = selector;
        EngineBlox.FunctionPermission memory perm = EngineBlox.FunctionPermission({
            functionSelector: selector,
            grantedActionsBitmap: EngineBlox.createBitmapFromActions(actions),
            handlerForSelectors: handlers
        });
        return IRuntimeRBAC.RoleConfigAction({
            actionType: IRuntimeRBAC.RoleConfigActionType.ADD_FUNCTION_TO_ROLE, data: abi.encode(role, perm)
        });
    }

    function _bits1(EngineBlox.TxAction x) private pure returns (EngineBlox.TxAction[] memory a) {
        a = new EngineBlox.TxAction[](1);
        a[0] = x;
    }

    function _bits2(EngineBlox.TxAction x, EngineBlox.TxAction y)
        private
        pure
        returns (EngineBlox.TxAction[] memory a)
    {
        a = new EngineBlox.TxAction[](2);
        a[0] = x;
        a[1] = y;
    }
}
