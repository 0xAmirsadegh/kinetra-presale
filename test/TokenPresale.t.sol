// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {KinetraToken} from "../src/KinetraToken.sol";
import {TokenPresale} from "../src/TokenPresale.sol";

contract TokenPresaleTest is Test {
    KinetraToken internal token;
    TokenPresale internal presale;

    address internal owner = makeAddr("owner");
    address internal alice = makeAddr("alice"); // allowlisted
    address internal bob = makeAddr("bob"); // allowlisted
    address internal carol = makeAddr("carol"); // public only
    address internal dave = makeAddr("dave"); // public only

    uint256 internal constant RATE = 10_000_000 ether; // 10M tokens per 1 ETH
    uint256 internal constant SOFT_CAP = 0.5 ether;
    uint256 internal constant HARD_CAP = 2 ether;
    uint256 internal constant MIN = 0.01 ether;
    uint256 internal constant MAX = 1 ether;
    uint16 internal constant TGE_BPS = 2_500; // 25% at finalization
    uint64 internal constant VESTING = 30 days;

    uint64 internal allowlistStart;
    uint64 internal publicStart;
    uint64 internal saleEnd;

    bytes32 internal leafAlice;
    bytes32 internal leafBob;
    bytes32 internal root;

    function setUp() public {
        vm.warp(1_700_000_000);
        allowlistStart = uint64(block.timestamp + 1 days);
        publicStart = uint64(block.timestamp + 2 days);
        saleEnd = uint64(block.timestamp + 9 days);

        token = new KinetraToken(owner);
        presale = new TokenPresale(token, _config(), owner);

        // Fund the sale with exactly enough tokens for the hard cap.
        // (Read tokensFor before vm.prank, which only applies to the next external call.)
        uint256 saleTokens = presale.tokensFor(HARD_CAP);
        vm.prank(owner);
        token.transfer(address(presale), saleTokens);

        // Two-leaf allowlist built the same way as OpenZeppelin's StandardMerkleTree.
        leafAlice = keccak256(bytes.concat(keccak256(abi.encode(alice))));
        leafBob = keccak256(bytes.concat(keccak256(abi.encode(bob))));
        root = leafAlice < leafBob
            ? keccak256(abi.encodePacked(leafAlice, leafBob))
            : keccak256(abi.encodePacked(leafBob, leafAlice));
        vm.prank(owner);
        presale.setMerkleRoot(root);

        vm.deal(alice, 10 ether);
        vm.deal(bob, 10 ether);
        vm.deal(carol, 10 ether);
        vm.deal(dave, 10 ether);
    }

    // ------------------------------------------------------------------
    // Helpers
    // ------------------------------------------------------------------

    function _config() internal view returns (TokenPresale.Config memory) {
        return TokenPresale.Config({
            rate: RATE,
            softCap: SOFT_CAP,
            hardCap: HARD_CAP,
            minContribution: MIN,
            maxContribution: MAX,
            allowlistStart: allowlistStart,
            publicStart: publicStart,
            end: saleEnd,
            tgeBps: TGE_BPS,
            vestingDuration: VESTING
        });
    }

    function _proof(bytes32 sibling) internal pure returns (bytes32[] memory p) {
        p = new bytes32[](1);
        p[0] = sibling;
    }

    function _none() internal pure returns (bytes32[] memory) {
        return new bytes32[](0);
    }

    function _buyPublic(address who, uint256 amount) internal {
        bytes32[] memory none = _none();
        vm.prank(who);
        presale.buy{value: amount}(none);
    }

    function _finalizeAfterEnd() internal {
        vm.warp(saleEnd);
        vm.prank(owner);
        presale.finalize();
    }

    // ------------------------------------------------------------------
    // Phases
    // ------------------------------------------------------------------

    function test_PhaseProgression() public {
        assertEq(uint256(presale.phase()), uint256(TokenPresale.Phase.Upcoming));
        vm.warp(allowlistStart);
        assertEq(uint256(presale.phase()), uint256(TokenPresale.Phase.Allowlist));
        vm.warp(publicStart);
        assertEq(uint256(presale.phase()), uint256(TokenPresale.Phase.Public));
        vm.warp(saleEnd);
        assertEq(uint256(presale.phase()), uint256(TokenPresale.Phase.Refunding)); // nothing raised
    }

    function test_RevertWhen_BuyingBeforeStart() public {
        bytes32[] memory none = _none();
        vm.prank(carol);
        vm.expectRevert(TokenPresale.NotOpen.selector);
        presale.buy{value: 0.1 ether}(none);
    }

    function test_RevertWhen_InvalidConfig() public {
        TokenPresale.Config memory c = _config();
        c.softCap = HARD_CAP + 1;
        vm.expectRevert(TokenPresale.InvalidConfig.selector);
        new TokenPresale(token, c, owner);
    }

    // ------------------------------------------------------------------
    // Allowlist
    // ------------------------------------------------------------------

    function test_AllowlistedBuyerCanBuyEarly() public {
        vm.warp(allowlistStart);
        bytes32[] memory proof = _proof(leafBob);
        vm.prank(alice);
        presale.buy{value: 0.1 ether}(proof);

        assertEq(presale.contributed(alice), 0.1 ether);
        assertEq(presale.purchased(alice), 1_000_000 ether);
        assertEq(presale.totalRaised(), 0.1 ether);
    }

    function test_RevertWhen_NotAllowlisted() public {
        vm.warp(allowlistStart);
        bytes32[] memory stolenProof = _proof(leafBob); // alice's proof, used by carol
        vm.prank(carol);
        vm.expectRevert(TokenPresale.NotAllowlisted.selector);
        presale.buy{value: 0.1 ether}(stolenProof);
    }

    function test_PublicPhaseNeedsNoProof() public {
        vm.warp(publicStart);
        _buyPublic(carol, 0.2 ether);
        assertEq(presale.purchased(carol), 2_000_000 ether);
    }

    // ------------------------------------------------------------------
    // Limits
    // ------------------------------------------------------------------

    function test_RevertWhen_BelowMinimum() public {
        vm.warp(publicStart);
        bytes32[] memory none = _none();
        vm.prank(carol);
        vm.expectRevert(TokenPresale.BelowMinimum.selector);
        presale.buy{value: MIN - 1}(none);
    }

    function test_RevertWhen_AboveWalletLimit() public {
        vm.warp(publicStart);
        _buyPublic(carol, 0.8 ether);
        bytes32[] memory none = _none();
        vm.prank(carol);
        vm.expectRevert(TokenPresale.AboveWalletLimit.selector);
        presale.buy{value: 0.3 ether}(none);
    }

    function test_HardCapPartialFillRefundsExcess() public {
        vm.warp(publicStart);
        _buyPublic(alice, 1 ether);
        _buyPublic(bob, 0.9 ether);

        uint256 before = carol.balance;
        _buyPublic(carol, 0.5 ether); // only 0.1 ETH left under the hard cap

        assertEq(presale.contributed(carol), 0.1 ether);
        assertEq(before - carol.balance, 0.1 ether);
        assertEq(presale.totalRaised(), HARD_CAP);
        assertEq(uint256(presale.phase()), uint256(TokenPresale.Phase.AwaitingFinalization));
    }

    function test_RevertWhen_SaleIsFull() public {
        vm.warp(publicStart);
        _buyPublic(alice, 1 ether);
        _buyPublic(bob, 1 ether);

        bytes32[] memory none = _none();
        vm.prank(dave);
        vm.expectRevert(TokenPresale.NotOpen.selector);
        presale.buy{value: 0.1 ether}(none);
    }

    function test_RevertWhen_SaleNotFunded() public {
        TokenPresale unfunded = new TokenPresale(token, _config(), owner);
        vm.warp(publicStart);
        bytes32[] memory none = _none();
        vm.prank(carol);
        vm.expectRevert(TokenPresale.InsufficientTokens.selector);
        unfunded.buy{value: 0.1 ether}(none);
    }

    function test_PauseBlocksBuying() public {
        vm.warp(publicStart);
        vm.prank(owner);
        presale.pause();

        bytes32[] memory none = _none();
        vm.prank(carol);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        presale.buy{value: 0.1 ether}(none);
    }

    // ------------------------------------------------------------------
    // Finalize & claim
    // ------------------------------------------------------------------

    function test_FinalizeSendsRaisedEthAndUnsoldTokens() public {
        vm.warp(publicStart);
        _buyPublic(carol, 0.6 ether);

        uint256 ownerEthBefore = owner.balance;
        uint256 ownerTokensBefore = token.balanceOf(owner);
        _finalizeAfterEnd();

        assertEq(owner.balance - ownerEthBefore, 0.6 ether);
        // 20M deposited, 6M sold, 14M unsold returned.
        assertEq(token.balanceOf(owner) - ownerTokensBefore, 14_000_000 ether);
        assertEq(token.balanceOf(address(presale)), 6_000_000 ether);
        assertEq(uint256(presale.phase()), uint256(TokenPresale.Phase.Claimable));
    }

    function test_RevertWhen_FinalizingEarly() public {
        vm.warp(publicStart);
        _buyPublic(carol, 0.6 ether);
        vm.prank(owner);
        vm.expectRevert(TokenPresale.SaleStillActive.selector);
        presale.finalize();
    }

    function test_RevertWhen_FinalizingBelowSoftCap() public {
        vm.warp(publicStart);
        _buyPublic(carol, 0.1 ether);
        vm.warp(saleEnd);
        vm.prank(owner);
        vm.expectRevert(TokenPresale.SoftCapNotReached.selector);
        presale.finalize();
    }

    function test_RevertWhen_NonOwnerFinalizes() public {
        vm.warp(publicStart);
        _buyPublic(carol, 0.6 ether);
        vm.warp(saleEnd);
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, carol));
        presale.finalize();
    }

    function test_ClaimUnlocksTgeThenLinearly() public {
        vm.warp(publicStart);
        _buyPublic(alice, 1 ether); // 10M tokens
        _finalizeAfterEnd();

        // 25% at finalization
        assertEq(presale.claimable(alice), 2_500_000 ether);
        vm.prank(alice);
        presale.claim();
        assertEq(token.balanceOf(alice), 2_500_000 ether);

        // halfway through vesting: 25% + 75% * 50% = 62.5%
        vm.warp(block.timestamp + VESTING / 2);
        assertEq(presale.vestedAmount(alice), 6_250_000 ether);
        assertEq(presale.claimable(alice), 3_750_000 ether);

        // fully vested
        vm.warp(block.timestamp + VESTING);
        vm.prank(alice);
        presale.claim();
        assertEq(token.balanceOf(alice), 10_000_000 ether);
        assertEq(presale.claimable(alice), 0);
    }

    function test_RevertWhen_ClaimingBeforeFinalize() public {
        vm.warp(publicStart);
        _buyPublic(alice, 1 ether);
        vm.prank(alice);
        vm.expectRevert(TokenPresale.NotClaimable.selector);
        presale.claim();
    }

    function test_RevertWhen_NothingToClaim() public {
        vm.warp(publicStart);
        _buyPublic(alice, 1 ether);
        _finalizeAfterEnd();
        vm.prank(dave);
        vm.expectRevert(TokenPresale.NothingToClaim.selector);
        presale.claim();
    }

    // ------------------------------------------------------------------
    // Refunds & cancel
    // ------------------------------------------------------------------

    function test_RefundWhenSoftCapMissed() public {
        vm.warp(publicStart);
        _buyPublic(carol, 0.1 ether);
        vm.warp(saleEnd);

        uint256 before = carol.balance;
        vm.prank(carol);
        presale.refund();

        assertEq(carol.balance - before, 0.1 ether);
        assertEq(presale.contributed(carol), 0);
        assertEq(presale.purchased(carol), 0);

        vm.prank(carol);
        vm.expectRevert(TokenPresale.NothingToRefund.selector);
        presale.refund();
    }

    function test_RevertWhen_RefundingDuringSale() public {
        vm.warp(publicStart);
        _buyPublic(carol, 0.1 ether);
        vm.prank(carol);
        vm.expectRevert(TokenPresale.NotRefunding.selector);
        presale.refund();
    }

    function test_CancelEnablesFullRefunds() public {
        vm.warp(publicStart);
        _buyPublic(carol, 0.6 ether); // above soft cap, but cancelled anyway
        vm.prank(owner);
        presale.cancel();

        assertEq(uint256(presale.phase()), uint256(TokenPresale.Phase.Refunding));
        uint256 before = carol.balance;
        vm.prank(carol);
        presale.refund();
        assertEq(carol.balance - before, 0.6 ether);
    }

    function test_RevertWhen_FinalizingAfterCancel() public {
        vm.warp(publicStart);
        _buyPublic(carol, 0.6 ether);
        vm.prank(owner);
        presale.cancel();
        vm.warp(saleEnd);
        vm.prank(owner);
        vm.expectRevert(TokenPresale.AlreadyClosed.selector);
        presale.finalize();
    }

    function test_OwnerRecoversTokensAfterFailure() public {
        vm.warp(publicStart);
        _buyPublic(carol, 0.1 ether);
        vm.warp(saleEnd);

        uint256 before = token.balanceOf(owner);
        vm.prank(owner);
        presale.recoverTokens();
        // Carol's 1M tokens stay reserved until she refunds.
        assertEq(token.balanceOf(owner) - before, 19_000_000 ether);
    }

    // ------------------------------------------------------------------
    // Fuzz
    // ------------------------------------------------------------------

    /// Claims can never exceed what was bought, at any point in time, and reach exactly that at the end.
    function testFuzz_ClaimsNeverExceedPurchase(uint256 amount, uint256 waitAfter) public {
        amount = bound(amount, SOFT_CAP, MAX);
        waitAfter = bound(waitAfter, 0, VESTING * 2);

        vm.warp(publicStart);
        _buyPublic(alice, amount);
        _finalizeAfterEnd();

        vm.warp(block.timestamp + waitAfter);
        if (presale.claimable(alice) > 0) {
            vm.prank(alice);
            presale.claim();
        }
        assertLe(token.balanceOf(alice), presale.purchased(alice));

        vm.warp(block.timestamp + VESTING);
        if (presale.claimable(alice) > 0) {
            vm.prank(alice);
            presale.claim();
        }
        assertEq(token.balanceOf(alice), presale.purchased(alice));
    }

    /// In a failed sale, every buyer gets back exactly what they paid and the contract ends empty.
    function testFuzz_RefundsReturnExactContributions(uint256 a, uint256 b) public {
        a = bound(a, MIN, 0.24 ether);
        b = bound(b, MIN, 0.24 ether); // a + b < soft cap

        vm.warp(publicStart);
        uint256 carolBefore = carol.balance;
        uint256 daveBefore = dave.balance;
        _buyPublic(carol, a);
        _buyPublic(dave, b);

        vm.warp(saleEnd);
        vm.prank(carol);
        presale.refund();
        vm.prank(dave);
        presale.refund();

        assertEq(carol.balance, carolBefore);
        assertEq(dave.balance, daveBefore);
        assertEq(address(presale).balance, 0);
        assertEq(presale.totalSold(), 0);
    }
}
