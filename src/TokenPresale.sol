// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {MerkleProof} from "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";

/// @title TokenPresale
/// @notice Fixed-price token sale with an allowlist phase, a public phase, soft and hard caps,
///         per-wallet limits, guaranteed refunds, and vested token claims.
/// @dev Buyer protections are enforced by the contract, not by trust in the team:
///      - Raised ETH can only leave to the owner after the soft cap is met and the sale is finalized.
///      - If the soft cap is missed, or the owner cancels, every buyer can refund their full contribution.
///      - The sale cannot sell more tokens than the contract holds.
///      - A purchase that would overshoot the hard cap is partially filled and the excess is returned.
///      Purchased tokens unlock as `tgeBps` at finalization, then linearly over `vestingDuration`.
contract TokenPresale is Ownable2Step, ReentrancyGuard, Pausable {
    using SafeERC20 for IERC20;

    enum Phase {
        Upcoming,
        Allowlist,
        Public,
        AwaitingFinalization,
        Claimable,
        Refunding
    }

    struct Config {
        uint256 rate; // tokens (18 decimals) per 1 ETH
        uint256 softCap; // wei
        uint256 hardCap; // wei
        uint256 minContribution; // wei, per purchase
        uint256 maxContribution; // wei, per wallet in total
        uint64 allowlistStart; // allowlist phase opens
        uint64 publicStart; // public phase opens (== allowlistStart for no allowlist phase)
        uint64 end; // sale closes
        uint16 tgeBps; // share unlocked at finalization, in basis points
        uint64 vestingDuration; // linear unlock of the rest after finalization, in seconds
    }

    uint256 private constant BPS = 10_000;

    IERC20 public immutable token;
    uint256 public immutable rate;
    uint256 public immutable softCap;
    uint256 public immutable hardCap;
    uint256 public immutable minContribution;
    uint256 public immutable maxContribution;
    uint64 public immutable allowlistStart;
    uint64 public immutable publicStart;
    uint64 public immutable end;
    uint16 public immutable tgeBps;
    uint64 public immutable vestingDuration;

    bytes32 public merkleRoot;
    bool public finalized;
    bool public cancelled;
    uint64 public claimStart;

    uint256 public totalRaised;
    uint256 public totalSold;
    uint256 public totalClaimed;

    mapping(address buyer => uint256) public contributed;
    mapping(address buyer => uint256) public purchased;
    mapping(address buyer => uint256) public claimed;

    event Purchased(address indexed buyer, uint256 ethAmount, uint256 tokenAmount);
    event Refunded(address indexed buyer, uint256 ethAmount);
    event Claimed(address indexed buyer, uint256 tokenAmount);
    event Finalized(uint256 totalRaised, uint256 unsoldTokens);
    event Cancelled();
    event MerkleRootUpdated(bytes32 root);

    error ZeroAddress();
    error InvalidConfig();
    error NotOpen();
    error NotAllowlisted();
    error BelowMinimum();
    error AboveWalletLimit();
    error HardCapReached();
    error InsufficientTokens();
    error SaleStillActive();
    error SoftCapNotReached();
    error NotRefunding();
    error NotClaimable();
    error NothingToClaim();
    error NothingToRefund();
    error AlreadyClosed();
    error EthTransferFailed();

    constructor(IERC20 token_, Config memory c, address initialOwner) Ownable(initialOwner) {
        if (address(token_) == address(0)) revert ZeroAddress();
        if (
            c.rate == 0 || c.hardCap == 0 || c.softCap > c.hardCap || c.minContribution > c.maxContribution
                || c.maxContribution == 0 || c.allowlistStart > c.publicStart || c.publicStart >= c.end
                || c.tgeBps > BPS
        ) revert InvalidConfig();

        token = token_;
        rate = c.rate;
        softCap = c.softCap;
        hardCap = c.hardCap;
        minContribution = c.minContribution;
        maxContribution = c.maxContribution;
        allowlistStart = c.allowlistStart;
        publicStart = c.publicStart;
        end = c.end;
        tgeBps = c.tgeBps;
        vestingDuration = c.vestingDuration;
    }

    // ----------------------------------------------------------------------
    // Buying
    // ----------------------------------------------------------------------

    /// @notice Buy tokens with ETH. Pass a Merkle proof during the allowlist phase (empty array otherwise).
    function buy(bytes32[] calldata proof) external payable nonReentrant whenNotPaused {
        Phase p = phase();
        if (p == Phase.Allowlist) {
            bytes32 leaf = keccak256(bytes.concat(keccak256(abi.encode(msg.sender))));
            if (!MerkleProof.verifyCalldata(proof, merkleRoot, leaf)) revert NotAllowlisted();
        } else if (p != Phase.Public) {
            revert NotOpen();
        }

        uint256 remaining = hardCap - totalRaised;
        if (remaining == 0) revert HardCapReached();
        uint256 accepted = msg.value > remaining ? remaining : msg.value;

        // The last buyer may fill a remainder smaller than the minimum.
        if (accepted < minContribution && accepted != remaining) revert BelowMinimum();
        if (contributed[msg.sender] + accepted > maxContribution) revert AboveWalletLimit();

        uint256 tokens = tokensFor(accepted);
        if (tokens == 0) revert BelowMinimum();
        if (totalSold + tokens > token.balanceOf(address(this))) revert InsufficientTokens();

        contributed[msg.sender] += accepted;
        purchased[msg.sender] += tokens;
        totalRaised += accepted;
        totalSold += tokens;

        emit Purchased(msg.sender, accepted, tokens);

        uint256 excess = msg.value - accepted;
        if (excess > 0) _sendEth(msg.sender, excess);
    }

    // ----------------------------------------------------------------------
    // After the sale
    // ----------------------------------------------------------------------

    /// @notice Owner closes a successful sale: raised ETH and unsold tokens go to the owner, claims open.
    function finalize() external onlyOwner nonReentrant {
        if (finalized || cancelled) revert AlreadyClosed();
        if (block.timestamp < end && totalRaised < hardCap) revert SaleStillActive();
        if (totalRaised < softCap) revert SoftCapNotReached();

        finalized = true;
        claimStart = uint64(block.timestamp);

        uint256 unsold = token.balanceOf(address(this)) - totalSold;
        if (unsold > 0) token.safeTransfer(owner(), unsold);
        _sendEth(owner(), totalRaised);

        emit Finalized(totalRaised, unsold);
    }

    /// @notice Owner can cancel before finalization; every buyer can then refund in full.
    function cancel() external onlyOwner {
        if (finalized || cancelled) revert AlreadyClosed();
        cancelled = true;
        emit Cancelled();
    }

    /// @notice Get your ETH back if the sale was cancelled or ended below the soft cap.
    function refund() external nonReentrant {
        if (phase() != Phase.Refunding) revert NotRefunding();
        uint256 amount = contributed[msg.sender];
        if (amount == 0) revert NothingToRefund();

        totalSold -= purchased[msg.sender];
        contributed[msg.sender] = 0;
        purchased[msg.sender] = 0;

        emit Refunded(msg.sender, amount);
        _sendEth(msg.sender, amount);
    }

    /// @notice Claim all tokens unlocked so far.
    function claim() external nonReentrant {
        if (!finalized) revert NotClaimable();
        uint256 amount = claimable(msg.sender);
        if (amount == 0) revert NothingToClaim();

        claimed[msg.sender] += amount;
        totalClaimed += amount;

        emit Claimed(msg.sender, amount);
        token.safeTransfer(msg.sender, amount);
    }

    /// @notice After a failed or cancelled sale, the owner can recover the tokens deposited for it.
    function recoverTokens() external onlyOwner {
        if (phase() != Phase.Refunding) revert NotRefunding();
        token.safeTransfer(owner(), token.balanceOf(address(this)) - totalSold);
    }

    // ----------------------------------------------------------------------
    // Admin
    // ----------------------------------------------------------------------

    function setMerkleRoot(bytes32 root) external onlyOwner {
        merkleRoot = root;
        emit MerkleRootUpdated(root);
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    // ----------------------------------------------------------------------
    // Views
    // ----------------------------------------------------------------------

    function phase() public view returns (Phase) {
        if (finalized) return Phase.Claimable;
        if (cancelled) return Phase.Refunding;
        if (block.timestamp < allowlistStart) return Phase.Upcoming;
        if (block.timestamp >= end || totalRaised >= hardCap) {
            return totalRaised >= softCap ? Phase.AwaitingFinalization : Phase.Refunding;
        }
        if (block.timestamp < publicStart) return Phase.Allowlist;
        return Phase.Public;
    }

    function tokensFor(uint256 ethAmount) public view returns (uint256) {
        return (ethAmount * rate) / 1e18;
    }

    /// @notice Tokens unlocked for `buyer` so far (claimed or not).
    function vestedAmount(address buyer) public view returns (uint256) {
        if (!finalized) return 0;
        uint256 total = purchased[buyer];
        uint256 atTge = (total * tgeBps) / BPS;
        if (vestingDuration == 0) return total;
        uint256 elapsed = block.timestamp - claimStart;
        if (elapsed >= vestingDuration) return total;
        return atTge + ((total - atTge) * elapsed) / vestingDuration;
    }

    function claimable(address buyer) public view returns (uint256) {
        return vestedAmount(buyer) - claimed[buyer];
    }

    // ----------------------------------------------------------------------
    // Internal
    // ----------------------------------------------------------------------

    function _sendEth(address to, uint256 amount) internal {
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert EthTransferFailed();
    }
}
