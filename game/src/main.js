// 借火渡口 · main.js — the flow of a game and its controls: the title, a round from choosing a
// card to the lending of the winning one, the end of a crossing, and the keyboard and mouse.
(function () {
  'use strict';
  const rules = window.Jiehuo.rules;
  const ferryman = window.Jiehuo.ferryman;
  const sound = window.Jiehuo.sound;
  const table = window.Jiehuo.table;

  const params = new URLSearchParams(window.location.search);
  const seed = Number(params.get('seed')) || (Date.now() >>> 0);
  const pace = params.get('fast') === '1' ? 0.12 : 1; // ?fast=1 shortens every wait, for tests
  const wait = function (ms) { return new Promise(function (resolve) { setTimeout(resolve, ms * pace); }); };
  const el = function (id) { return document.getElementById(id); };

  let state = null;
  let memory = null;
  let rng = null;
  let gamesPlayed = 0;
  let chosenId = null;
  let busy = false;
  let screen = 'title';

  // ---------- screens ----------

  function showScreen(name) {
    screen = name;
    document.body.dataset.screen = name;
    el('screen-title').hidden = name !== 'title';
    el('screen-game').hidden = name !== 'game';
  }

  function closeOverlays() {
    ['overlay-end', 'overlay-rules', 'overlay-confirm'].forEach(function (id) { el(id).hidden = true; });
  }

  function startGame() {
    state = rules.createGame();
    memory = ferryman.createMemory();
    rng = rules.makeRng(seed + gamesPlayed * 7919);
    gamesPlayed += 1;
    chosenId = null;
    busy = false;
    closeOverlays();
    showScreen('game');
    table.clearSlots();
    table.setBanner('');
    refresh();
    say('夜里过江，先点亮三盏灯的人走。');
    el('btn-play').focus();
  }

  function backToTitle() {
    closeOverlays();
    showScreen('title');
    el('btn-start').focus();
  }

  // ---------- drawing the whole table from the state ----------

  function travelerHand() {
    return rules.sortHand(state.hands.player.slice());
  }

  function ferrymanHand() {
    return rules.sortHand(state.hands.ai.slice());
  }

  function refresh() {
    table.drawHand(el('player-hand'), travelerHand(), chosenId);
    table.drawOpponentHand(el('ai-hand'), ferrymanHand());
    table.drawLamps(el('lamps-player'), state.lamps.player);
    table.drawLamps(el('lamps-ai'), state.lamps.ai);
    el('count-player').textContent = String(state.lamps.player);
    el('count-ai').textContent = String(state.lamps.ai);
    el('score-player').className = 'score score-player' + (state.lamps.player > 0 ? ' player-lit' : '');
    el('score-ai').className = 'score score-ai' + (state.lamps.ai > 0 ? ' ai-lit' : '');
    el('round-label').textContent = '第 ' + state.round + ' 轮';
    el('ai-count').textContent = '船夫的手牌 · ' + state.hands.ai.length + ' 张';
    table.drawLog(el('log-list'), state.history);
    table.drawAsh(el('ash-cards'), el('ash-count'), state.ash);
    el('hint').innerHTML = coachLine();
    el('btn-play').disabled = busy || chosenId === null;
    el('player-hand').querySelectorAll('.card').forEach(function (card) { card.classList.toggle('locked', busy); });
  }

  function say(text) {
    const bubble = el('ai-say');
    bubble.textContent = text;
    bubble.classList.add('show');
  }

  /**
   * The line under the hand: what matters in the round to come. It points at the lent card when the
   * ferryman holds a strong one, and at the traveler's own unbeatable card when they hold it.
   */
  function coachLine() {
    if (!state || state.phase !== 'choose') return '';
    const lent = ferrymanHand().filter(function (card) { return card.borrowedFrom === 'player'; });
    const strong = lent.filter(function (card) { return card.value >= 7; });
    const mine = travelerHand();
    const myTop = mine.length > 0 ? mine[mine.length - 1] : null;
    const hisTop = ferrymanHand().reduce(function (top, card) { return Math.max(top, card.value); }, 0);
    if (strong.length > 0) {
      return '船夫手里那张带火印的<b>' + rules.cardName(strong[0]) + '</b>，是你刚借出去的。这一轮多半要输：用最小的牌，把它换回来。';
    }
    if (state.round === 1) {
      return '选一张牌打出：再点一次，或按回车。不妨先用<b>最大的那张</b>试试，看看会发生什么。';
    }
    if (myTop && myTop.value > hisTop) {
      return '最旺的火<b>' + rules.cardName(myTop) + '</b>在你手里，现在打出去必赢一轮。';
    }
    if (lent.length > 0) return '船夫手里有你借出的' + rules.cardName(lent[0]) + '。赢下的牌都会借给对手。';
    return '赢下的牌要借给对手：<b>能用小牌赢，就别用大牌</b>。';
  }

  // ---------- choosing ----------

  function choose(cardId, viaKeyboard) {
    if (busy || chosenId === cardId) return;
    chosenId = cardId;
    sound.play('select');
    refresh();
    if (viaKeyboard) {
      const card = el('player-hand').querySelector('[data-id="' + cardId + '"]');
      if (card) card.focus();
    }
  }

  function moveChoice(step) {
    const mine = travelerHand();
    if (mine.length === 0) return;
    const at = mine.findIndex(function (card) { return card.id === chosenId; });
    const next = at < 0 ? (step > 0 ? mine.length - 1 : 0) : (at + step + mine.length) % mine.length;
    choose(mine[next].id, true);
  }

  function chooseByValue(value) {
    const card = travelerHand().find(function (c) { return c.value === value; });
    if (card) choose(card.id, true);
  }

  // ---------- a round, from the chosen card to the lending ----------

  async function playChosen() {
    if (busy || !state || state.phase !== 'choose') return;
    const card = state.hands.player.find(function (c) { return c.id === chosenId; });
    if (!card) return;
    busy = true;
    const source = el('player-hand').querySelector('[data-id="' + card.id + '"]');
    const from = table.boxOf(source);
    sound.play('play');

    // The ferryman picks his card in the dark, before he sees the traveler's.
    const aiCard = ferryman.chooseCard(state, memory, rng);
    const record = rules.resolveRound(state, card.id, aiCard.id);
    chosenId = null;
    refresh();
    await table.flyCard(card, from, table.boxOf(table.slotWell('slot-player')), false);
    table.placeInSlot('slot-player', card);
    sound.play('flip');
    await table.flipIntoSlot('slot-ai', aiCard);
    await wait(240);

    // The reckoning: whose lamp is lit.
    const won = record.outcome === 'player';
    const tied = record.outcome === 'tie';
    const winnerSlot = won ? 'slot-player' : 'slot-ai';
    const loserSlot = won ? 'slot-ai' : 'slot-player';
    if (tied) {
      table.setBanner('两团火相抵，一起烧成灰', 'tie');
      sound.play('tie');
    } else if (won) {
      table.setBanner(rules.cardName(card) + ' 点亮你的一盏灯', 'win');
      sound.play('lamp-win');
      table.cardInSlot('slot-player').classList.add('winning');
      table.cardInSlot('slot-ai').classList.add('losing');
    } else {
      table.setBanner(rules.cardName(aiCard) + ' 点亮船夫的一盏灯', 'lose');
      sound.play('lamp-lose');
      table.cardInSlot('slot-ai').classList.add('winning');
      table.cardInSlot('slot-player').classList.add('losing');
    }
    table.drawLamps(el('lamps-player'), state.lamps.player);
    table.drawLamps(el('lamps-ai'), state.lamps.ai);
    el('count-player').textContent = String(state.lamps.player);
    el('count-ai').textContent = String(state.lamps.ai);
    table.drawLog(el('log-list'), state.history);
    say(ferryman.remarkFor(record));
    await wait(1150);

    // The lending: the winning card goes to the loser's hand, the losing card to the ash.
    const ashBox = table.boxOf(el('ash-cards'));
    const toAsh = { left: ashBox.left + 44, top: ashBox.top + 6, width: 46 };
    if (tied) {
      table.setBanner('两张牌都进了灰堆', 'tie');
      const first = table.boxOf(table.cardInSlot('slot-player'));
      const second = table.boxOf(table.cardInSlot('slot-ai'));
      table.cardInSlot('slot-player').style.visibility = 'hidden';
      table.cardInSlot('slot-ai').style.visibility = 'hidden';
      sound.play('tie');
      await Promise.all([
        table.flyCard(record.playerCard, first, { left: ashBox.left + 18, top: ashBox.top + 6, width: 46 }, false),
        table.flyCard(record.aiCard, second, toAsh, false),
      ]);
    } else {
      const loser = rules.otherSide(record.lit);
      const winningCard = record.borrowed;
      const losingCard = loser === 'player' ? record.playerCard : record.aiCard;
      table.setBanner(loser === 'player'
        ? '船夫的' + rules.cardName(winningCard) + ' 借给了你'
        : rules.cardName(winningCard) + ' 借给了船夫', loser === 'player' ? 'win' : 'lose');
      const fromWinner = table.boxOf(table.cardInSlot(winnerSlot));
      const fromLoser = table.boxOf(table.cardInSlot(loserSlot));
      table.cardInSlot(winnerSlot).style.visibility = 'hidden';
      table.cardInSlot(loserSlot).style.visibility = 'hidden';
      let landing;
      if (loser === 'player') {
        landing = table.hiddenCardBox(function () { table.drawHand(el('player-hand'), travelerHand(), null); }, el('player-hand'), winningCard.id);
      } else {
        landing = table.hiddenCardBox(function () { table.drawOpponentHand(el('ai-hand'), ferrymanHand()); }, el('ai-hand'), winningCard.id);
      }
      sound.play('borrow');
      await Promise.all([
        table.flyCard(winningCard, fromWinner, landing, true),
        table.flyCard(losingCard, fromLoser, toAsh, false),
      ]);
    }
    table.clearSlots();
    table.drawAsh(el('ash-cards'), el('ash-count'), state.ash);
    await wait(380);

    busy = false;
    if (state.phase === 'over') {
      refresh();
      return showEnd();
    }
    refresh();
  }

  // ---------- the end of a crossing ----------

  function lessonLine() {
    const cameBack = state.history.some(function (r) { return r.outcome === 'ai' && r.aiCard.owner === 'player'; });
    const lentStrong = state.history.some(function (r) { return r.outcome === 'player' && r.borrowed.value >= 7; });
    if (cameBack && lentStrong) {
      return '你用大牌赢下那一轮时，把大牌借给了船夫；下一轮，他就用它赢回了一盏灯。能用小牌赢的时候，别用大牌。';
    }
    if (state.result === 'player') return '这一局你守住了自己的火：只在它必胜的时候才打出去。';
    if (state.result === 'draw') return '火牌烧尽也分不出胜负。下一次，试着用最小的牌去输，把大牌留给必胜的一轮。';
    return '赢下的牌都会借给对手。先想一想下一轮，再决定这一轮用哪张。';
  }

  function showEnd() {
    const rounds = state.history.length;
    const words = {
      player: { look: 'won', kicker: '三灯既明', title: '渡江而去', line: '你在第 ' + rounds + ' 轮点亮了第三盏灯，船夫解缆相送。' },
      ai: { look: 'lost', kicker: '灯火在船夫那边先亮了', title: '留在渡口', line: state.endReason === 'lamps' ? '船夫先点亮了三盏灯。这一夜，你留在渡口。' : '你的火牌用完了，灯却不够。这一夜，你留在渡口。' },
      draw: { look: 'drawn', kicker: '江雾太重', title: '无人渡江', line: '火牌烧尽，两岸的灯一样多。天亮前，谁也没有过江。' },
    }[state.result];
    const panel = el('overlay-end').querySelector('.panel');
    panel.className = 'panel panel-end ' + words.look;
    el('end-kicker').textContent = words.kicker;
    el('end-title').textContent = words.title;
    el('end-line').textContent = words.line;
    const tally = [['轮数', rounds], ['你点亮的灯', state.lamps.player], ['船夫点亮的灯', state.lamps.ai], ['你借出的牌', rules.timesLent(state, 'player')]];
    el('end-tally').innerHTML = tally.map(function (pair) { return '<div><dt>' + pair[0] + '</dt><dd>' + pair[1] + '</dd></div>'; }).join('');
    el('end-lesson').textContent = lessonLine();
    el('overlay-end').hidden = false;
    sound.play(state.result === 'player' ? 'victory' : state.result === 'ai' ? 'defeat' : 'tie');
    el('btn-again').focus();
  }

  // ---------- sound and panels ----------

  function drawSoundButton() {
    const button = el('btn-sound');
    button.textContent = sound.isMuted() ? '静音' : '声音';
    button.setAttribute('aria-pressed', sound.isMuted() ? 'false' : 'true');
  }

  function toggleSound() {
    sound.setMuted(!sound.isMuted());
    drawSoundButton();
  }

  function openRules() {
    sound.play('ui');
    el('overlay-rules').hidden = false;
    el('btn-rules-close').focus();
  }

  function closeRules() {
    el('overlay-rules').hidden = true;
  }

  function openConfirm() {
    if (screen !== 'game' || state.phase === 'over') return;
    el('overlay-confirm').hidden = false;
    el('btn-confirm-no').focus();
  }

  function closeConfirm() {
    el('overlay-confirm').hidden = true;
  }

  // ---------- input ----------

  el('player-hand').addEventListener('click', function (event) {
    const card = event.target.closest('.card');
    if (!card || busy) return;
    if (card.dataset.id === chosenId) playChosen();
    else choose(card.dataset.id, false);
  });
  el('btn-play').addEventListener('click', playChosen);
  el('btn-start').addEventListener('click', function () { sound.startAmbient(); sound.play('ui'); startGame(); });
  el('btn-again').addEventListener('click', function () { sound.play('ui'); startGame(); });
  el('btn-title').addEventListener('click', function () { sound.play('ui'); backToTitle(); });
  el('btn-rules').addEventListener('click', openRules);
  el('btn-rules-2').addEventListener('click', openRules);
  el('btn-rules-close').addEventListener('click', closeRules);
  el('btn-sound').addEventListener('click', toggleSound);
  el('btn-restart').addEventListener('click', openConfirm);
  el('btn-confirm-yes').addEventListener('click', function () { sound.play('ui'); startGame(); });
  el('btn-confirm-no').addEventListener('click', closeConfirm);

  document.addEventListener('keydown', function (event) {
    const key = event.key;
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    // A panel is open: Esc leaves it.
    if (!el('overlay-rules').hidden) { if (key === 'Escape' || key === 'Enter') { event.preventDefault(); closeRules(); } return; }
    if (!el('overlay-confirm').hidden) { if (key === 'Escape') { event.preventDefault(); closeConfirm(); } return; }

    if (screen === 'title') {
      if (key === 'Enter' || key === ' ') { event.preventDefault(); el('btn-start').click(); }
      return;
    }
    if (!el('overlay-end').hidden) {
      if (key === 'Enter' || key === ' ' || key === 'r' || key === 'R') { event.preventDefault(); startGame(); }
      else if (key === 'Escape') backToTitle();
      return;
    }
    if (screen !== 'game') return;

    if (key === 'm' || key === 'M') { toggleSound(); return; }
    if (key === 'h' || key === 'H' || key === '?') { openRules(); return; }
    if (key === 'r' || key === 'R') { openConfirm(); return; }
    if (busy) return;

    if (key === 'ArrowLeft' || key === 'ArrowUp') { event.preventDefault(); moveChoice(-1); return; }
    if (key === 'ArrowRight' || key === 'ArrowDown') { event.preventDefault(); moveChoice(1); return; }
    if (key.length === 1 && key >= '1' && key <= '9') { chooseByValue(Number(key)); return; }
    if (key === 'Enter' || key === ' ') {
      // Enter or Space on a card the keyboard focused acts on that card.
      const focused = document.activeElement && document.activeElement.closest ? document.activeElement.closest('#player-hand .card') : null;
      if (focused) {
        event.preventDefault();
        if (focused.dataset.id === chosenId) playChosen();
        else choose(focused.dataset.id, true);
        return;
      }
      if (chosenId !== null) { event.preventDefault(); playChosen(); }
    }
  });

  // ---------- start ----------

  table.drawStars(el('stars'), 90);
  sound.loadMuted();
  drawSoundButton();
  showScreen('title');

  // A read-only handle for tests: the state of the game in play.
  window.__jiehuo = {
    version: '0.1.0',
    seed,
    state: function () { return state; },
    isBusy: function () { return busy; },
    chosen: function () { return chosenId; },
  };
})();
