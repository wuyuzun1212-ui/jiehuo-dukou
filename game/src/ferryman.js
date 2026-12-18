// 借火渡口 · ferryman.js — how the ferryman chooses his card. Pure functions over the rules: no DOM.
// The first game teaches the one trade the game is about: the traveler wins a round, the ferryman
// holds the card that won it, and he plays that very card back in the next round. After that he
// plays to win, by judgement with a little unpredictability.
(function (root) {
  'use strict';
  const rules = (typeof module !== 'undefined' && module.exports) ? require('./rules.js') : root.Jiehuo.rules;

  /** What the ferryman remembers of one game: how far the opening lesson has run. */
  function createMemory() {
    return { lesson: 'opening', returnId: null }; // lesson: 'opening' | 'returning' | 'done'
  }

  /** A card in the ferryman's hand that the traveler lent him. */
  function lentByTraveler(card) {
    return card.owner === 'player';
  }

  function lowestCard(cards) {
    return rules.sortHand(cards.slice())[0];
  }

  function highestCard(cards) {
    const sorted = rules.sortHand(cards.slice());
    return sorted[sorted.length - 1];
  }

  /**
   * The card the ferryman plays this round. `rng` is a function giving numbers from 0 to under 1.
   */
  function chooseCard(state, memory, rng) {
    const hand = state.hands.ai;
    if (hand.length === 0) throw new Error('The ferryman has no card to play.');

    // The lesson, part one: open with a middling card so the traveler can win a round...
    if (memory.lesson === 'opening') {
      const lent = hand.find(lentByTraveler);
      if (lent) {
        memory.lesson = 'returning';
        memory.returnId = lent.id;
      } else if (state.round === 1) {
        return hand.find(function (card) { return card.id === 'a4'; }) || lowestCard(hand);
      } else {
        // ...and if the traveler did not win, offer the weakest fire until a round is won.
        return lowestCard(hand);
      }
    }

    // The lesson, part two: play the lent card back at the one who lent it.
    if (memory.lesson === 'returning') {
      memory.lesson = 'done';
      return hand.find(function (card) { return card.id === memory.returnId; })
        || hand.find(lentByTraveler)
        || lowestCard(hand);
    }

    return judgedCard(state, rng);
  }

  /**
   * The ferryman's judgement. He can count the traveler's hand: every card is public once played,
   * lent or burnt, so he scores each of his cards against each card the traveler may hold.
   */
  function judgedCard(state, rng) {
    const hand = state.hands.ai;
    const theirs = state.hands.player;
    const myLamps = state.lamps.ai;
    const theirLamps = state.lamps.player;
    const theirTop = Math.max.apply(null, theirs.map(function (card) { return card.value; }));
    const sureWins = hand.filter(function (card) { return card.value > theirTop; });

    // A lamp from crossing, or the traveler a lamp from it: this round decides the game.
    if (myLamps === rules.LAMPS_TO_WIN - 1 || theirLamps === rules.LAMPS_TO_WIN - 1) {
      if (sureWins.length > 0) return lowestCard(sureWins);
      return highestCard(hand);
    }

    // How much he minds lending a strong card: more when behind, since a lent card lights the
    // traveler's lamp next round.
    const keep = myLamps < theirLamps ? 0.95 : myLamps > theirLamps ? 0.35 : 0.6;
    const weights = likelyPlays(hand, theirs);
    const scores = hand.map(function (card) { return expectedScore(card, theirs, weights, keep); });
    return softmaxPick(hand, scores, 0.35, rng);
  }

  /**
   * How likely each of the traveler's cards is to be played, as weights. A traveler facing a card
   * they cannot beat tends to give up a weak one, and a traveler holding the best card in play
   * tends to play it.
   */
  function likelyPlays(hand, theirs) {
    const myTop = highestCard(hand).value;
    const theirTop = Math.max.apply(null, theirs.map(function (card) { return card.value; }));
    return theirs.map(function (card) {
      if (myTop > theirTop) return 1 + 2 * (1 - card.value / 9); // they cannot win: expect a small card
      if (card.value > myTop) return 3; // their unbeatable card: expect it
      return 1;
    });
  }

  /**
   * A card's score against the traveler's hand, by weights: a lamp won is +1 less the cost of lending
   * the card, a lamp lost is -1 softened by the card gained, a tie burns a card from each side.
   */
  function expectedScore(card, theirs, weights, keep) {
    let score = 0;
    let weight = 0;
    for (let i = 0; i < theirs.length; i++) {
      const other = theirs[i];
      let outcome;
      if (card.value > other.value) outcome = 1 - keep * card.value / 9;
      else if (card.value < other.value) outcome = -1 + keep * (other.value - card.value) / 9;
      else outcome = 0.15 + 0.25 * other.value / 9;
      score += weights[i] * outcome;
      weight += weights[i];
    }
    return score / weight;
  }

  /** A card chosen at random, the better scores more likely: `heat` is how much the score matters. */
  function softmaxPick(cards, scores, heat, rng) {
    const weights = scores.map(function (score) { return Math.exp(score / heat); });
    let pick = rng() * weights.reduce(function (sum, w) { return sum + w; }, 0);
    for (let i = 0; i < cards.length; i++) {
      pick -= weights[i];
      if (pick <= 0) return cards[i];
    }
    return cards[cards.length - 1];
  }

  /** Something the ferryman says, by what just happened in a round. */
  function remarkFor(record) {
    if (record.outcome === 'tie') return '两团火烧成一堆灰，谁也没沾光。';
    if (record.outcome === 'ai') {
      return record.aiCard.owner === 'player' ? '借来的火，烧得也旺。' : '这盏灯，归我。';
    }
    return record.borrowed.value >= 7 ? '好火。借我一用。' : '这一轮让你，下一轮再说。';
  }

  const ferryman = { createMemory, chooseCard, judgedCard, softmaxPick, remarkFor };

  if (typeof module !== 'undefined' && module.exports) module.exports = ferryman;
  else (root.Jiehuo = root.Jiehuo || {}).ferryman = ferryman;
})(typeof window !== 'undefined' ? window : globalThis);
