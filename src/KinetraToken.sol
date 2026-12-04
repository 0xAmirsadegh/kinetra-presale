// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Burnable} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import {ERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";

/// @title KinetraToken (KNTR)
/// @notice Fixed-supply ERC-20 with gasless approvals (EIP-2612) and holder burning.
/// @dev The full supply is minted once to a treasury. No mint function, no owner.
contract KinetraToken is ERC20, ERC20Burnable, ERC20Permit {
    /// @notice Total and maximum supply: 500,000,000 KNTR (18 decimals).
    uint256 public constant MAX_SUPPLY = 500_000_000 ether;

    error ZeroAddress();

    constructor(address treasury) ERC20("Kinetra", "KNTR") ERC20Permit("Kinetra") {
        if (treasury == address(0)) revert ZeroAddress();
        _mint(treasury, MAX_SUPPLY);
    }
}
