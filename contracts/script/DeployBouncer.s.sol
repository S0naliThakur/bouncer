// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {Script} from "forge-std/Script.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {EngineBlox} from "@bloxchain/contracts/core/lib/EngineBlox.sol";
import {IGuardController} from "@bloxchain/contracts/core/execution/interface/IGuardController.sol";
import {IRuntimeRBAC} from "@bloxchain/contracts/core/access/interface/IRuntimeRBAC.sol";
import {GuardControllerDefinitions as GCD} from
    "@bloxchain/contracts/core/execution/lib/definitions/GuardControllerDefinitions.sol";
import {RuntimeRBACDefinitions as RBD} from
    "@bloxchain/contracts/core/access/lib/definitions/RuntimeRBACDefinitions.sol";

import {BouncerAccount} from "../src/BouncerAccount.sol";
import {Settlement} from "../src/Settlement.sol";
import {MockStablecoin} from "../src/MockStablecoin.sol";
import {ISwapRouter02} from "../src/interfaces/ISwapRouter02.sol";
import {INonfungiblePositionManager, IUniswapV3PoolState} from "./interfaces/IUniswapV3Periphery.sol";
import {BouncerPolicy} from "./lib/BouncerPolicy.sol";

/// @title DeployBouncer
/// @notice Deploys and configures the whole on-chain side of Bouncer on Sepolia, in order:
///         1. the demo tokens (mUSDC, mEURC) and their Uniswap v3 pool with full-range liquidity;
///         2. the governed account (`BouncerAccount`) and `Settlement`;
///         3. the account's guard and role configuration from `BouncerPolicy` (owner-signed, broadcaster-submitted);
///         4. the one-time bounded allowance for `Settlement`, after which `approve` is closed again.
/// @dev The fork test `test/fork/BouncerAccount.fork.t.sol` runs this exact `deploy` function.
///      Run: `forge script script/DeployBouncer.s.sol --rpc-url sepolia --broadcast` (keys from the environment).
contract DeployBouncer is Script {
    // Uniswap v3 on Sepolia (official deployments.json).
    ISwapRouter02 public constant ROUTER = ISwapRouter02(0x3bFA4769FB09eefC5a80d6E87c3B9C650f7Ae48E);
    INonfungiblePositionManager public constant POSITION_MANAGER =
        INonfungiblePositionManager(0x1238536071E1c677A632429e3655c799b22cDA52);

    uint24 public constant POOL_FEE = 500; // tick spacing 10 (checked on the Sepolia factory)
    int24 public constant FULL_RANGE_TICK = 887_270; // largest multiple of 10 inside Uniswap's MAX_TICK
    uint256 public constant TIMELOCK = 1 days; // BouncerAccount minimum
    /// @dev Inner gas for configuration batches. Measured on live Sepolia: the role batch needs well over 5M
    ///      when each step is its own transaction (cold storage); fork tests run setUp as one warm transaction.
    uint256 public constant CONFIG_GAS = 30_000_000;

    // 1 mEURC = 1.08 mUSDC. Both tokens have 6 decimals, so raw-unit prices equal display prices.
    uint256 public constant USD_PER_EUR_NUM = 108;
    uint256 public constant USD_PER_EUR_DEN = 100;
    /// @dev Settlement's loss bound for mUSDC -> mEURC: at most 1.08 * 1.02 mUSDC per mEURC.
    uint256 public constant MAX_USDC_PER_EURC = 1.1016e18;

    uint256 public constant POOL_LIQUIDITY = 100_000e6; // of each token, from the owner
    uint256 public constant TREASURY_FUNDING = 25_000e6; // mUSDC minted to the account
    uint256 public constant SETTLEMENT_ALLOWANCE = 10_000e6; // bounded; top-ups are a deliberate owner operation

    struct Config {
        uint256 ownerPk;
        uint256 broadcasterPk;
        address agent;
        address approver;
        address recovery;
        address[] payees;
    }

    struct Deployment {
        address account;
        address settlement;
        address usdc;
        address eurc;
        address pool;
        uint256 startBlock;
    }

    error PoolPriceMismatch(uint160 expected, uint160 actual);
    error ConfigStepFailed(string step, uint8 status);

    function run() external returns (Deployment memory d) {
        d = deploy(configFromEnv());
        _writeDeployment(d);
    }

    function configFromEnv() public view returns (Config memory c) {
        c.ownerPk = vm.envUint("OWNER_PRIVATE_KEY");
        c.broadcasterPk = vm.envUint("BROADCASTER_PRIVATE_KEY");
        c.agent = vm.envAddress("AGENT_ADDRESS");
        c.approver = vm.envAddress("POLICY_ADDRESS");
        c.recovery = vm.envAddress("RECOVERY_ADDRESS");
        c.payees = new address[](2);
        c.payees[0] = vm.envAddress("ALICE_ADDRESS");
        c.payees[1] = vm.envAddress("BOB_ADDRESS");
    }

    function deploy(Config memory c) public returns (Deployment memory d) {
        address owner = vm.addr(c.ownerPk);
        d.startBlock = block.number;

        vm.startBroadcast(c.ownerPk);
        MockStablecoin usdc = new MockStablecoin("Bouncer Mock USD Coin", "mUSDC", owner);
        MockStablecoin eurc = new MockStablecoin("Bouncer Mock Euro Coin", "mEURC", owner);
        d.usdc = address(usdc);
        d.eurc = address(eurc);
        d.pool = _createPool(owner, usdc, eurc);

        BouncerAccount account = new BouncerAccount(owner, vm.addr(c.broadcasterPk), c.recovery, TIMELOCK);
        Settlement.PairConfig[] memory pairs = new Settlement.PairConfig[](1);
        pairs[0] = Settlement.PairConfig({
            tokenIn: d.usdc, tokenOut: d.eurc, fee: POOL_FEE, maxInPerOut: MAX_USDC_PER_EURC
        });
        Settlement settlement = new Settlement(address(account), ROUTER, pairs);
        usdc.mint(address(account), TREASURY_FUNDING);
        vm.stopBroadcast();

        d.account = address(account);
        d.settlement = address(settlement);

        address[] memory tokens = new address[](2);
        tokens[0] = d.usdc;
        tokens[1] = d.eurc;
        _guardBatch(c, account, "guard", BouncerPolicy.guardActions(d.settlement, tokens, c.payees));
        _roleBatch(c, account, "roles", BouncerPolicy.roleActions(c.agent, c.approver));

        // One-time bounded allowance for Settlement, then close `approve` again.
        _guardBatch(c, account, "allowance-open", BouncerPolicy.allowanceOpenGuardActions(d.usdc));
        _roleBatch(c, account, "allowance-roles", BouncerPolicy.allowanceRoleActions());
        _ownerRequestAndApprove(
            c,
            account,
            "allowance",
            d.usdc,
            BouncerPolicy.APPROVE_OPERATION_TYPE,
            BouncerPolicy.APPROVE_SELECTOR,
            abi.encode(d.settlement, SETTLEMENT_ALLOWANCE)
        );
        _guardBatch(c, account, "allowance-close", BouncerPolicy.allowanceCloseGuardActions(d.usdc));
    }

    // ------------------------------------------------------------------ Uniswap pool

    function _createPool(address owner, MockStablecoin usdc, MockStablecoin eurc) internal returns (address pool) {
        (address token0, address token1) =
            address(usdc) < address(eurc) ? (address(usdc), address(eurc)) : (address(eurc), address(usdc));
        // price = token1 per token0 (raw units). mEURC per mUSDC = 100/108; mUSDC per mEURC = 108/100.
        (uint256 num, uint256 den) = token0 == address(usdc)
            ? (USD_PER_EUR_DEN, USD_PER_EUR_NUM)
            : (USD_PER_EUR_NUM, USD_PER_EUR_DEN);
        uint160 sqrtPriceX96 = uint160(Math.sqrt((num << 192) / den));

        pool = POSITION_MANAGER.createAndInitializePoolIfNecessary(token0, token1, POOL_FEE, sqrtPriceX96);
        // `IfNecessary` silently keeps an existing pool's price; refuse to add liquidity at anyone else's price.
        (uint160 actual,,,,,,) = IUniswapV3PoolState(pool).slot0();
        if (actual != sqrtPriceX96) revert PoolPriceMismatch(sqrtPriceX96, actual);

        usdc.mint(owner, POOL_LIQUIDITY);
        eurc.mint(owner, POOL_LIQUIDITY);
        usdc.approve(address(POSITION_MANAGER), POOL_LIQUIDITY);
        eurc.approve(address(POSITION_MANAGER), POOL_LIQUIDITY);
        POSITION_MANAGER.mint(
            INonfungiblePositionManager.MintParams({
                token0: token0,
                token1: token1,
                fee: POOL_FEE,
                tickLower: -FULL_RANGE_TICK,
                tickUpper: FULL_RANGE_TICK,
                amount0Desired: POOL_LIQUIDITY,
                amount1Desired: POOL_LIQUIDITY,
                amount0Min: 0,
                amount1Min: 0,
                recipient: owner,
                deadline: block.timestamp + 1 hours
            })
        );
    }

    // ------------------------------------------------------------------ governed configuration

    function _guardBatch(
        Config memory c,
        BouncerAccount account,
        string memory step,
        IGuardController.GuardConfigAction[] memory actions
    ) internal {
        EngineBlox.MetaTransaction memory mt = _ownerSigned(
            c,
            account,
            GCD.GUARD_CONFIG_BATCH_META_SELECTOR,
            address(account),
            GCD.CONTROLLER_CONFIG_BATCH,
            GCD.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR,
            abi.encode(actions)
        );
        vm.broadcast(c.broadcasterPk);
        uint256 txId = account.guardConfigBatchRequestAndApprove(mt);
        _requireCompleted(c, account, step, txId);
    }

    function _roleBatch(
        Config memory c,
        BouncerAccount account,
        string memory step,
        IRuntimeRBAC.RoleConfigAction[] memory actions
    ) internal {
        EngineBlox.MetaTransaction memory mt = _ownerSigned(
            c,
            account,
            RBD.ROLE_CONFIG_BATCH_META_SELECTOR,
            address(account),
            RBD.ROLE_CONFIG_BATCH,
            RBD.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR,
            abi.encode(actions)
        );
        vm.broadcast(c.broadcasterPk);
        uint256 txId = account.roleConfigBatchRequestAndApprove(mt);
        _requireCompleted(c, account, step, txId);
    }

    function _ownerRequestAndApprove(
        Config memory c,
        BouncerAccount account,
        string memory step,
        address target,
        bytes32 operationType,
        bytes4 selector,
        bytes memory params
    ) internal {
        EngineBlox.MetaTransaction memory mt = _ownerSigned(
            c, account, GCD.REQUEST_AND_APPROVE_EXECUTION_SELECTOR, target, operationType, selector, params
        );
        vm.broadcast(c.broadcasterPk);
        uint256 txId = account.requestAndApproveExecution(mt);
        _requireCompleted(c, account, step, txId);
    }

    /// @dev Builds a new request-and-approve meta-transaction and signs its EIP-712 digest with the owner key.
    ///      `maxGasPrice = 0` means no gas-price cap, so a gas spike cannot strand a signed approval.
    function _ownerSigned(
        Config memory c,
        BouncerAccount account,
        bytes4 handler,
        address target,
        bytes32 operationType,
        bytes4 executionSelector,
        bytes memory params
    ) internal view returns (EngineBlox.MetaTransaction memory mt) {
        address owner = vm.addr(c.ownerPk);
        EngineBlox.MetaTxParams memory mp = account.createMetaTxParams(
            address(account),
            handler,
            EngineBlox.TxAction.SIGN_META_REQUEST_AND_APPROVE,
            block.timestamp + 1 hours,
            0,
            owner
        );
        mt = account.generateUnsignedMetaTransactionForNew(
            owner, target, 0, CONFIG_GAS, operationType, executionSelector, params, mp
        );
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(c.ownerPk, mt.message);
        mt.signature = abi.encodePacked(r, s, v);
    }

    /// @dev A mined request can still fail inside; stop the deployment if any step did not complete.
    ///      `getTransaction` is permission-gated, so read it as the owner.
    function _requireCompleted(Config memory c, BouncerAccount account, string memory step, uint256 txId)
        internal
    {
        vm.prank(vm.addr(c.ownerPk));
        EngineBlox.TxStatus status = account.getTransaction(txId).status;
        if (status != EngineBlox.TxStatus.COMPLETED) revert ConfigStepFailed(step, uint8(status));
    }

    // ------------------------------------------------------------------ output

    function _writeDeployment(Deployment memory d) internal {
        string memory k = "deployment";
        vm.serializeUint(k, "chainId", block.chainid);
        vm.serializeUint(k, "startBlock", d.startBlock);
        vm.serializeAddress(k, "bouncerAccount", d.account);
        vm.serializeAddress(k, "settlement", d.settlement);
        vm.serializeAddress(k, "mUSDC", d.usdc);
        vm.serializeAddress(k, "mEURC", d.eurc);
        vm.serializeAddress(k, "pool", d.pool);
        vm.serializeUint(k, "poolFee", POOL_FEE);
        vm.serializeAddress(k, "swapRouter02", address(ROUTER));
        string memory json = vm.serializeAddress(k, "positionManager", address(POSITION_MANAGER));
        vm.writeJson(json, string.concat(vm.projectRoot(), "/../deployments/sepolia.json"));
    }
}
