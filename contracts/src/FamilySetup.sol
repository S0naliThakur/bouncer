// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {GuardControllerDefinitions as GCD} from
    "@bloxchain/contracts/core/execution/lib/definitions/GuardControllerDefinitions.sol";
import {RuntimeRBACDefinitions as RBD} from
    "@bloxchain/contracts/core/access/lib/definitions/RuntimeRBACDefinitions.sol";
import {BouncerPolicy} from "../script/lib/BouncerPolicy.sol";

/// @title FamilySetup
/// @notice Read-only helper for self-serve families. Returns each owner-signed configuration step of a new Bouncer
///         account exactly as `BouncerPolicy` builds it, which is also what `DeployBouncer` sends and the fork tests
///         check. The app asks this contract for a step, the guardian's wallet signs it, and the broadcaster submits
///         it, so the app never rebuilds permission data by hand.
/// @dev Holds no state and no funds; it cannot change any account. Every step still needs the owner's signature.
contract FamilySetup {
    /// @notice How the account receives a step.
    enum Kind {
        GuardBatch, // guardConfigBatchRequestAndApprove
        RoleBatch, // roleConfigBatchRequestAndApprove
        Execution // requestAndApproveExecution
    }

    /// @notice One step: the arguments of `generateUnsignedMetaTransactionForNew` plus the meta-tx handler.
    struct Step {
        Kind kind;
        bytes4 handlerSelector;
        address target;
        bytes32 operationType;
        bytes4 executionSelector;
        bytes params;
    }

    /// @notice Number of steps in `setupStep`.
    uint256 public constant SETUP_STEPS = 6;

    /// @notice Step `index` of the initial configuration, in the order `DeployBouncer.deploy` applies them:
    ///         0 guard (settle, tokens, empty payee allowlist), 1 roles, 2 allowance-open, 3 allowance-roles,
    ///         4 the bounded allowance for Settlement, 5 allowance-close.
    function setupStep(
        uint256 index,
        address account,
        address settlement,
        address spendToken,
        address payoutToken,
        address agent,
        address approver,
        uint256 allowance
    ) external pure returns (Step memory s) {
        if (index == 0) {
            address[] memory tokens = new address[](2);
            tokens[0] = spendToken;
            tokens[1] = payoutToken;
            return _guard(account, abi.encode(BouncerPolicy.guardActions(settlement, tokens, new address[](0))));
        }
        if (index == 1) return _role(account, abi.encode(BouncerPolicy.roleActions(agent, approver)));
        if (index == 2) return _guard(account, abi.encode(BouncerPolicy.allowanceOpenGuardActions(spendToken)));
        if (index == 3) return _role(account, abi.encode(BouncerPolicy.allowanceRoleActions()));
        if (index == 4) {
            return Step({
                kind: Kind.Execution,
                handlerSelector: GCD.REQUEST_AND_APPROVE_EXECUTION_SELECTOR,
                target: spendToken,
                operationType: BouncerPolicy.APPROVE_OPERATION_TYPE,
                executionSelector: BouncerPolicy.APPROVE_SELECTOR,
                params: abi.encode(settlement, allowance)
            });
        }
        if (index == 5) return _guard(account, abi.encode(BouncerPolicy.allowanceCloseGuardActions(spendToken)));
        revert("FamilySetup: no such step");
    }

    /// @notice Adds one person to the account's payee allowlist.
    function addPayeeStep(address account, address payee) external pure returns (Step memory) {
        return _guard(account, abi.encode(BouncerPolicy.addPayeeActions(payee)));
    }

    function _guard(address account, bytes memory params) private pure returns (Step memory) {
        return Step({
            kind: Kind.GuardBatch,
            handlerSelector: GCD.GUARD_CONFIG_BATCH_META_SELECTOR,
            target: account,
            operationType: GCD.CONTROLLER_CONFIG_BATCH,
            executionSelector: GCD.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR,
            params: params
        });
    }

    function _role(address account, bytes memory params) private pure returns (Step memory) {
        return Step({
            kind: Kind.RoleBatch,
            handlerSelector: RBD.ROLE_CONFIG_BATCH_META_SELECTOR,
            target: account,
            operationType: RBD.ROLE_CONFIG_BATCH,
            executionSelector: RBD.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR,
            params: params
        });
    }
}
