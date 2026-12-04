// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {TokenPresale} from "../src/TokenPresale.sol";

/// @notice Deploys an additional sale round for an existing token, e.g. a short "seed round" used to
///         demonstrate finalization, vested claims or refunds end to end.
/// @dev Required env: KNTR_TOKEN. Optional env (defaults in brackets):
///      ROUND_MINUTES [20], SOFT_CAP [0.0002 ETH], HARD_CAP [0.01 ETH], TGE_BPS [2000], VESTING_DAYS [30].
contract DeployRound is Script {
    function run() external returns (TokenPresale presale) {
        address deployer = msg.sender;
        IERC20 token = IERC20(vm.envAddress("KNTR_TOKEN"));
        uint64 minutes_ = uint64(vm.envOr("ROUND_MINUTES", uint256(20)));
        uint256 softCap = vm.envOr("SOFT_CAP", uint256(0.0002 ether));
        uint256 hardCap = vm.envOr("HARD_CAP", uint256(0.01 ether));
        uint16 tgeBps = uint16(vm.envOr("TGE_BPS", uint256(2_000)));
        uint64 vestingDays = uint64(vm.envOr("VESTING_DAYS", uint256(30)));

        uint64 nowTs = uint64(block.timestamp);
        TokenPresale.Config memory c = TokenPresale.Config({
            rate: 1_000_000 ether,
            softCap: softCap,
            hardCap: hardCap,
            minContribution: 0.0001 ether,
            maxContribution: hardCap,
            allowlistStart: nowTs,
            publicStart: nowTs,
            end: nowTs + minutes_ * 1 minutes,
            tgeBps: tgeBps,
            vestingDuration: vestingDays * 1 days
        });

        vm.startBroadcast();
        presale = new TokenPresale(token, c, deployer);
        require(token.transfer(address(presale), presale.tokensFor(hardCap)), "round funding failed");
        vm.stopBroadcast();

        console2.log("TokenPresale (round):", address(presale));
        console2.log("Ends at (unix)      :", c.end);
    }
}
