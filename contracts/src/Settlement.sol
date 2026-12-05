// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";
import {ISwapRouter02} from "./interfaces/ISwapRouter02.sol";

/// @title Settlement
/// @notice The one contract a Bouncer governed account (a Bloxchain `BasicAccount`) calls to settle an invoice.
///         It records the invoice as paid and, when the payee prefers a different token, converts the
///         account's funds through a Uniswap v3 pool chosen by the owner, never by the caller.
/// @dev The payee is NOT paid here. The governed account attaches the payment to the same request, and
///      Bloxchain checks the payee against its on-chain recipient allowlist and pays them after this call
///      succeeds. If that payment fails, the whole execution reverts, including the `paid` flag.
///
///      Security model: the caller is the governed account, whose requests may be made by
///      a compromised agent key. So the caller can choose amounts but cannot choose the pool or fee tier, and
///      the input spent per unit of output is capped by an owner-set rate. Output always returns to the account.
contract Settlement is ReentrancyGuardTransient {
    using SafeERC20 for IERC20;

    /// @notice Conversion route between two tokens, set by the owner.
    /// @param fee Uniswap v3 fee tier of the only pool this pair may use.
    /// @param maxInPerOut Upper bound on `amountIn / amountOut`, scaled by 1e18, in raw token units.
    struct Pair {
        uint24 fee;
        uint256 maxInPerOut;
    }

    /// @notice Initial pair configuration passed to the constructor.
    struct PairConfig {
        address tokenIn;
        address tokenOut;
        uint24 fee;
        uint256 maxInPerOut;
    }

    /// @notice The governed account: the only caller of `settle` and the only owner of pair configuration.
    address public immutable account;
    /// @notice Uniswap SwapRouter02.
    ISwapRouter02 public immutable router;

    /// @notice Invoice ids already settled. Makes settlement idempotent on-chain.
    mapping(bytes32 invoiceId => bool) public paid;
    /// @notice Allowed conversion routes; `maxInPerOut == 0` means the pair is disabled.
    mapping(address tokenIn => mapping(address tokenOut => Pair)) public pairs;

    event Settled(
        bytes32 indexed invoiceId,
        bytes32 indexed payeeNode,
        address tokenIn,
        address tokenOut,
        uint256 amountOut,
        uint256 amountIn
    );
    event PairSet(address indexed tokenIn, address indexed tokenOut, uint24 fee, uint256 maxInPerOut);

    error NotAccount(address caller);
    error AlreadyPaid(bytes32 invoiceId);
    error PairNotEnabled(address tokenIn, address tokenOut);
    error MaxInAboveBound(uint256 maxIn, uint256 bound);
    error ZeroAmount();
    error ZeroAddress();
    error SameToken();

    modifier onlyAccount() {
        if (msg.sender != account) revert NotAccount(msg.sender);
        _;
    }

    constructor(address account_, ISwapRouter02 router_, PairConfig[] memory initialPairs) {
        if (account_ == address(0) || address(router_) == address(0)) revert ZeroAddress();
        account = account_;
        router = router_;
        for (uint256 i = 0; i < initialPairs.length; ++i) {
            PairConfig memory p = initialPairs[i];
            _setPair(p.tokenIn, p.tokenOut, p.fee, p.maxInPerOut);
        }
    }

    /// @notice Enables, changes or (with `maxInPerOut == 0`) disables a conversion route.
    /// @dev Only the governed account can call this, so a change is itself a governed, time-locked request.
    function setPair(address tokenIn, address tokenOut, uint24 fee, uint256 maxInPerOut) external onlyAccount {
        _setPair(tokenIn, tokenOut, fee, maxInPerOut);
    }

    /// @notice Settles one invoice.
    /// @param invoiceId Unique invoice id (derived off-chain from the source and the invoice reference).
    /// @param tokenIn Token the account spends.
    /// @param tokenOut Token the payee prefers; the attached payment pays `amountOut` of it.
    /// @param amountOut Exact amount of `tokenOut` the account must hold for the attached payment.
    /// @param maxIn Most `tokenIn` the account may spend; ignored when `tokenIn == tokenOut`.
    /// @param payeeNode ENS namehash of the payee, recorded in the event.
    /// @return amountIn The `tokenIn` actually spent (equal to `amountOut` when no conversion is needed).
    function settle(
        bytes32 invoiceId,
        address tokenIn,
        address tokenOut,
        uint256 amountOut,
        uint256 maxIn,
        bytes32 payeeNode
    ) external nonReentrant onlyAccount returns (uint256 amountIn) {
        if (amountOut == 0) revert ZeroAmount();
        if (paid[invoiceId]) revert AlreadyPaid(invoiceId);
        paid[invoiceId] = true;

        if (tokenIn == tokenOut) {
            amountIn = amountOut;
        } else {
            amountIn = _convert(tokenIn, tokenOut, amountOut, maxIn);
        }

        // `amountIn` is only known after the swap. Re-entry is blocked by `nonReentrant` and the router is fixed.
        // forge-lint: disable-next-line(reentrancy-events)
        emit Settled(invoiceId, payeeNode, tokenIn, tokenOut, amountOut, amountIn);
    }

    function _convert(address tokenIn, address tokenOut, uint256 amountOut, uint256 maxIn)
        private
        returns (uint256 amountIn)
    {
        Pair memory p = pairs[tokenIn][tokenOut];
        if (p.maxInPerOut == 0) revert PairNotEnabled(tokenIn, tokenOut);
        uint256 bound = (amountOut * p.maxInPerOut) / 1e18;
        if (maxIn > bound) revert MaxInAboveBound(maxIn, bound);

        IERC20 inToken = IERC20(tokenIn);
        // `msg.sender == account` (enforced by `onlyAccount`): the account only ever spends its own funds.
        inToken.safeTransferFrom(msg.sender, address(this), maxIn);
        inToken.forceApprove(address(router), maxIn);

        amountIn = router.exactOutputSingle(
            ISwapRouter02.ExactOutputSingleParams({
                tokenIn: tokenIn,
                tokenOut: tokenOut,
                fee: p.fee,
                recipient: account,
                amountOut: amountOut,
                amountInMaximum: maxIn,
                sqrtPriceLimitX96: 0
            })
        );

        inToken.forceApprove(address(router), 0);
        uint256 unused = maxIn - amountIn;
        if (unused != 0) inToken.safeTransfer(account, unused);
    }

    // Reverts inside the constructor's loop are intended: an invalid initial pair must fail the deployment.
    // forge-lint: disable-next-item(require-revert-in-loop)
    function _setPair(address tokenIn, address tokenOut, uint24 fee, uint256 maxInPerOut) private {
        if (tokenIn == address(0) || tokenOut == address(0)) revert ZeroAddress();
        if (tokenIn == tokenOut) revert SameToken();
        pairs[tokenIn][tokenOut] = Pair({fee: fee, maxInPerOut: maxInPerOut});
        emit PairSet(tokenIn, tokenOut, fee, maxInPerOut);
    }
}
