// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {Account} from "@bloxchain/contracts/core/pattern/Account.sol";
import {SharedValidation} from "@bloxchain/contracts/core/lib/utils/SharedValidation.sol";

/// @title BouncerAccount
/// @notice The governed treasury an AI accounts-payable agent pays from. A Bloxchain core `Account`
///         (GuardController + RuntimeRBAC + SecureOwnable) with attached payments ENABLED, so every payout
///         rides on a governed request and Bloxchain checks its recipient against the on-chain payee allowlist.
/// @dev Why not the factory-minted `BasicAccount`: it deliberately disables attached payments (it reverts
///      `executeWithPayment` and refuses `ATTACHED_PAYMENT_RECIPIENT` allowlist entries). Bouncer's core rule,
///      "the agent can only pay allowlisted payees", is exactly that allowlist, so this account keeps it.
///      Everything else matches `BasicAccount`: the same 1 to 90 day time-lock bounds, and the governance
///      engine is the official Bloxchain library deployment, linked at build time (see foundry.toml).
contract BouncerAccount is Account {
    uint256 public constant MIN_TIME_LOCK_PERIOD = 1 days;
    uint256 public constant MAX_TIME_LOCK_PERIOD = 90 days;

    /// @param initialOwner Owner: configures the account and approves "amber" payments.
    /// @param broadcaster Submits signed meta-transactions; cannot sign approvals itself.
    /// @param recovery Recovery address.
    /// @param timeLockPeriodSec Delay before a direct (non-signed) approval may execute.
    constructor(address initialOwner, address broadcaster, address recovery, uint256 timeLockPeriodSec) {
        initialize(initialOwner, broadcaster, recovery, timeLockPeriodSec, address(0));
    }

    function initialize(
        address initialOwner,
        address broadcaster,
        address recovery,
        uint256 timeLockPeriodSec,
        address eventForwarder
    ) public virtual override initializer {
        _validateTimeLockBounds(timeLockPeriodSec);
        Account.initialize(initialOwner, broadcaster, recovery, timeLockPeriodSec, eventForwarder);
    }

    function _updateTimeLockPeriod(uint256 newTimeLockPeriodSec) internal virtual override {
        _validateTimeLockBounds(newTimeLockPeriodSec);
        super._updateTimeLockPeriod(newTimeLockPeriodSec);
    }

    function _validateTimeLockBounds(uint256 timeLockPeriodSec) internal pure {
        if (timeLockPeriodSec < MIN_TIME_LOCK_PERIOD || timeLockPeriodSec > MAX_TIME_LOCK_PERIOD) {
            revert SharedValidation.InvalidTimeLockPeriod(timeLockPeriodSec);
        }
    }
}
