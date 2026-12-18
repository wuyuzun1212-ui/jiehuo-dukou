// 借火渡口 · rules.js — the rules of the game as pure functions: no DOM, no randomness, no sound.
// A round: each side plays one card. The higher value lights one of its side's lamps. The winning card
// is lent to the loser (it goes into the loser's hand, marked as borrowed) and the losing card is
// burnt to the ash pile. Equal values burn both cards and light nothing. Three lamps win the crossing.
(function (root) {
  'use strict';

  /** Lamps a side needs lit to cross the river. */
  const LAMPS_TO_WIN = 3;

  /** Every card value, once per side. */
  const VALUES = [1, 2, 3, 4, 5, 6, 7, 8, 9];

  /**
   * The three fire materials, the game's suits. They differ in colour and shape and tell a card's
   * strength at a glance: no suit beats another, the value alone is compared.
   */
  const SUITS = {
    wood: { key: 'wood', name: '柴', values: [1, 2, 3] },
    charcoal: { key: 'charcoal', name: '炭', values: [4, 5, 6] },
    oil: { key: 'oil', name: '油', values: [7, 8, 9] },
  };

  /** The suit of a card value: wood burns low, charcoal middling, oil fiercest. */
  function suitOf(value) {
    if (value <= 3) return SUITS.wood;
    if (value <= 6) return SUITS.charcoal;
    return SUITS.oil;
  }

  /** The other side: 'player' and 'ai'. */
  function otherSide(side) {
    return side === 'player' ? 'ai' : 'player';
  }

  /**
   * A card. `owner` is the side it was dealt to; `borrowedFrom` is the side it was lent by, or null
   * while it is still with its first holder.
   */
  function makeCard(owner, value) {
    return { id: owner[0] + value, owner, value, suit: suitOf(value).key, borrowedFrom: null };
  }

  /** A side's opening hand: 1 to 9, each value once. */
  function dealHand(owner) {
    return VALUES.map(function (value) { return makeCard(owner, value); });
  }

  /** A fresh game. */
  function createGame() {
    return {
      round: 1,
      phase: 'choose', // 'choose' while a round waits for its two cards, 'over' once the crossing is decided
      lamps: { player: 0, ai: 0 },
      hands: { player: dealHand('player'), ai: dealHand('ai') },
      ash: [], // burnt cards, oldest first
      history: [], // one record per played round
      lastRound: null,
      result: null, // 'player' | 'ai' | 'draw' once the game is over
      endReason: null, // 'lamps' when three lamps were lit, 'no-cards' when a hand ran out
    };
  }

  /** The cards a side may play now, lowest value first. */
  function legalMoves(state, side) {
    return sortHand(state.hands[side].slice());
  }

  /** A hand in play order: borrowed cards sit among the rest by value. */
  function sortHand(cards) {
    return cards.sort(function (a, b) { return a.value - b.value || a.id.localeCompare(b.id); });
  }

  /** A card's reading in words: 油九, 炭四, 柴一. */
  function cardName(card) {
    return suitOf(card.value).name + card.value;
  }

  function findCard(hand, cardId) {
    return hand.find(function (card) { return card.id === cardId; }) || null;
  }

  function removeCard(hand, card) {
    hand.splice(hand.indexOf(card), 1);
  }

  /**
   * Play one round: both cards leave their hands and the rules settle them.
   * Returns the round's record:
   *   outcome  'player' | 'ai' | 'tie'
   *   lit      the side whose lamp was lit, or null on a tie
   *   borrowed the card that was lent to the loser, or null
   */
  function resolveRound(state, playerCardId, aiCardId) {
    if (state.phase !== 'choose') throw new Error('The crossing is over: no round can be played.');
    // Both cards are checked before either leaves its hand, so a refused round changes nothing.
    const playerCard = findCard(state.hands.player, playerCardId);
    if (!playerCard) throw new Error('The player must play a card from the player\'s hand.');
    const aiCard = findCard(state.hands.ai, aiCardId);
    if (!aiCard) throw new Error('The ferryman must play a card from the ferryman\'s hand.');
    removeCard(state.hands.player, playerCard);
    removeCard(state.hands.ai, aiCard);

    let outcome = 'tie';
    if (playerCard.value > aiCard.value) outcome = 'player';
    else if (aiCard.value > playerCard.value) outcome = 'ai';

    const record = { round: state.round, playerCard, aiCard, outcome, lit: null, borrowed: null };

    if (outcome === 'tie') {
      // Two equal fires burn each other out.
      state.ash.push(playerCard, aiCard);
    } else {
      const winner = outcome;
      const loser = otherSide(winner);
      const winningCard = winner === 'player' ? playerCard : aiCard;
      const losingCard = winner === 'player' ? aiCard : playerCard;
      winningCard.borrowedFrom = winner;
      state.hands[loser].push(winningCard);
      state.ash.push(losingCard);
      state.lamps[winner] += 1;
      record.lit = winner;
      record.borrowed = winningCard;
    }

    state.history.push(record);
    state.lastRound = record;
    settleGame(state);
    if (state.phase === 'choose') state.round += 1;
    return record;
  }

  /**
   * Whether the crossing is decided: a side with three lamps, or a side with no card left to play
   * (only many ties empty a hand), when more lamps win and equal lamps draw the night.
   */
  function settleGame(state) {
    if (state.lamps.player >= LAMPS_TO_WIN) return endGame(state, 'player', 'lamps');
    if (state.lamps.ai >= LAMPS_TO_WIN) return endGame(state, 'ai', 'lamps');
    if (state.hands.player.length === 0 || state.hands.ai.length === 0) {
      const lamps = state.lamps.player - state.lamps.ai;
      return endGame(state, lamps > 0 ? 'player' : lamps < 0 ? 'ai' : 'draw', 'no-cards');
    }
    return null;
  }

  function endGame(state, result, reason) {
    state.phase = 'over';
    state.result = result;
    state.endReason = reason;
    return result;
  }

  /** How many times a side lent a winning card to the other. */
  function timesLent(state, side) {
    return state.history.filter(function (r) { return r.lit === side; }).length;
  }

  /** A seeded generator of numbers from 0 to under 1 (mulberry32), for tests and repeatable games. */
  function makeRng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const rules = {
    LAMPS_TO_WIN, VALUES, SUITS, suitOf, otherSide, makeCard, dealHand, createGame, legalMoves, sortHand,
    cardName, resolveRound, settleGame, timesLent, makeRng,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = rules;
  else (root.Jiehuo = root.Jiehuo || {}).rules = rules;
})(typeof window !== 'undefined' ? window : globalThis);
