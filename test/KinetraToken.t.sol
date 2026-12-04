// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {KinetraToken} from "../src/KinetraToken.sol";

contract KinetraTokenTest is Test {
    KinetraToken internal token;
    address internal treasury = makeAddr("treasury");

    function setUp() public {
        token = new KinetraToken(treasury);
    }

    function test_MetadataAndSupply() public view {
        assertEq(token.name(), "Kinetra");
        assertEq(token.symbol(), "KNTR");
        assertEq(token.totalSupply(), 500_000_000 ether);
        assertEq(token.balanceOf(treasury), token.MAX_SUPPLY());
    }

    function test_RevertWhen_TreasuryIsZero() public {
        vm.expectRevert(KinetraToken.ZeroAddress.selector);
        new KinetraToken(address(0));
    }

    function test_BurnReducesSupply() public {
        vm.prank(treasury);
        token.burn(1_000 ether);
        assertEq(token.totalSupply(), token.MAX_SUPPLY() - 1_000 ether);
    }
}
