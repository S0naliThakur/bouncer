// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

/// @notice The subset of Uniswap's SwapRouter02 that Settlement uses.
/// @dev SwapRouter02's `ExactOutputSingleParams` has no `deadline` field (unlike the v3 SwapRouter).
///      Selector `exactOutputSingle((address,address,uint24,address,uint256,uint256,uint160))` = 0x5023b4df,
///      present in the Sepolia deployment 0x3bFA4769FB09eefC5a80d6E87c3B9C650f7Ae48E.
interface ISwapRouter02 {
    struct ExactOutputSingleParams {
        address tokenIn;
        address tokenOut;
        uint24 fee;
        address recipient;
        uint256 amountOut;
        uint256 amountInMaximum;
        uint160 sqrtPriceLimitX96;
    }

    function exactOutputSingle(ExactOutputSingleParams calldata params)
        external
        payable
        returns (uint256 amountIn);
}
