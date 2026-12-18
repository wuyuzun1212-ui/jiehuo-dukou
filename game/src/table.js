// 借火渡口 · table.js — drawing the table: cards, lanterns, the log, the ash pile, and the
// movements between them. It reads the rules' state and writes the page; it never changes a game.
(function (root) {
  'use strict';

  const HAND_CARD_WIDTH = 86;
  const PIPS = { wood: '#pip-wood', charcoal: '#pip-charcoal', oil: '#pip-oil' };

  /** Scatter a few stars over the sky, the same pattern each time. */
  function drawStars(container, count) {
    let seed = 7;
    const next = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < count; i += 1) {
      const star = document.createElement('i');
      star.style.left = (next() * 100).toFixed(2) + '%';
      star.style.top = (next() * 100).toFixed(2) + '%';
      star.style.animationDelay = (next() * 4).toFixed(2) + 's';
      star.style.opacity = (0.3 + next() * 0.6).toFixed(2);
      container.appendChild(star);
    }
  }

  /** A face-up card's printing: value and suit in two corners and large in the middle. */
  function faceMarkup(card) {
    const pip = '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="' + PIPS[card.suit] + '"/></svg>';
    const corner = '<b>' + card.value + '</b>' + pip;
    return '<span class="corner tl">' + corner + '</span>'
      + '<span class="centre"><b>' + card.value + '</b>' + pip + '</span>'
      + '<span class="corner br">' + corner + '</span>';
  }

  /** A card's back, with the burning seal when the card was lent by the other side. */
  function backMarkup(lent) {
    return '<span class="emblem"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#shape-flame"/></svg></span>'
      + (lent ? '<span class="seal">借</span>' : '');
  }

  /** The card's name for reading aloud: 油九, 炭四, 柴一. */
  function spokenName(card) {
    const names = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
    return root.Jiehuo.rules.SUITS[card.suit].name + names[card.value];
  }

  /** A card element. In the hand it is a button; elsewhere a plain box. */
  function cardElement(card, options) {
    const o = options || {};
    const el = document.createElement(o.button ? 'button' : 'div');
    if (o.button) el.type = 'button';
    el.className = 'card suit-' + card.suit + (o.faceUp ? '' : ' back') + (o.extra ? ' ' + o.extra : '');
    el.dataset.id = card.id;
    if (o.faceUp) {
      el.innerHTML = faceMarkup(card) + (card.borrowedFrom ? '<span class="seal teal">借</span>' : '');
      el.setAttribute('aria-label', spokenName(card) + (card.borrowedFrom ? '，船夫借给你的' : '') + '，点数 ' + card.value);
    } else {
      el.innerHTML = backMarkup(card.borrowedFrom);
    }
    return el;
  }

  /** The player's hand, fanned, one card perhaps lifted as chosen. */
  function drawHand(container, cards, chosenId) {
    container.innerHTML = '';
    const width = container.clientWidth;
    const step = Math.min(94, (width - 140) / Math.max(cards.length, 1));
    cards.forEach(function (card, i) {
      const el = cardElement(card, { button: true, faceUp: true });
      const offset = i - (cards.length - 1) / 2;
      el.style.left = (width / 2 + offset * step - HAND_CARD_WIDTH / 2).toFixed(1) + 'px';
      el.style.top = (container.clientHeight - HAND_CARD_WIDTH * 1.44 - 10 + Math.abs(offset) * 2.2).toFixed(1) + 'px';
      el.style.setProperty('--r', (offset * 1.5).toFixed(2) + 'deg');
      el.style.zIndex = String(i + 1);
      if (card.id === chosenId) el.classList.add('selected');
      el.setAttribute('aria-pressed', card.id === chosenId ? 'true' : 'false');
      container.appendChild(el);
    });
  }

  /** The ferryman's hand, face down; a card the traveler lent him carries the burning seal. */
  function drawOpponentHand(container, cards) {
    container.innerHTML = '';
    const width = container.clientWidth;
    const step = Math.min(46, (width - 58) / Math.max(cards.length, 1));
    cards.forEach(function (card, i) {
      const el = cardElement(card, { faceUp: false });
      el.style.setProperty('--card-w', '58px');
      const offset = i - (cards.length - 1) / 2;
      el.style.left = (width / 2 + offset * step - 29).toFixed(1) + 'px';
      el.style.top = (container.clientHeight - 86 + Math.abs(offset) * 1.6).toFixed(1) + 'px';
      el.style.setProperty('--r', (-offset * 1.4).toFixed(2) + 'deg');
      el.style.zIndex = String(i + 1);
      container.appendChild(el);
    });
  }

  /** Three lanterns, the first `lit` of them burning. */
  function drawLamps(container, lit) {
    container.innerHTML = '';
    for (let i = 0; i < root.Jiehuo.rules.LAMPS_TO_WIN; i += 1) {
      const lamp = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      lamp.setAttribute('viewBox', '0 0 32 46');
      lamp.setAttribute('class', 'lamp' + (i < lit ? ' lit' : ''));
      lamp.innerHTML = '<use href="#shape-lamp"/>';
      container.appendChild(lamp);
    }
  }

  /** One line in the crossing log for each round played, the latest at the bottom. */
  function drawLog(list, history) {
    list.innerHTML = '';
    if (history.length === 0) {
      list.innerHTML = '<li class="empty">还没有人点灯。</li>';
      return;
    }
    history.slice(-5).forEach(function (record) {
      const item = document.createElement('li');
      const mine = spokenName(record.playerCard);
      const his = spokenName(record.aiCard);
      let text;
      let kind;
      if (record.outcome === 'player') {
        kind = 'won';
        text = '你的' + mine + ' 胜过 ' + his + '。你点亮一盏灯，<em>' + mine + ' 借给了船夫</em>。';
      } else if (record.outcome === 'ai') {
        kind = 'lost';
        text = his + ' 胜过你的' + mine + '。船夫点亮一盏灯，<em>' + his + ' 借给了你</em>。';
      } else {
        kind = 'tied';
        text = mine + ' 对上 ' + his + '，两张一起烧掉。';
      }
      item.className = kind;
      item.innerHTML = '<i></i><span><b>第 ' + record.round + ' 轮</b> ' + text + '</span>';
      list.appendChild(item);
    });
    const round = history[history.length - 1].round;
    list.setAttribute('aria-label', '已进行 ' + round + ' 轮');
  }

  /** The ash pile: the last burnt cards, greyed, and how many lie under them. */
  function drawAsh(container, countLine, ash) {
    container.innerHTML = '';
    ash.slice(-3).forEach(function (card, i) {
      const el = cardElement(card, { faceUp: true });
      el.style.left = (18 + i * 26).toFixed(1) + 'px';
      el.style.setProperty('--r', (i * 8 - 8).toFixed(1) + 'deg');
      container.appendChild(el);
    });
    countLine.textContent = ash.length === 0 ? '还没有牌烧掉' : '烧掉了 ' + ash.length + ' 张牌';
  }

  function setBanner(text, kind) {
    const banner = document.getElementById('banner');
    banner.className = 'banner' + (kind ? ' ' + kind : '');
    banner.textContent = text || '';
    if (text) void banner.offsetWidth; // restart the fade
    banner.classList.toggle('show', Boolean(text));
  }

  function clearSlots() {
    ['slot-ai', 'slot-player'].forEach(function (id) {
      const well = document.querySelector('#' + id + ' .slot-well');
      well.innerHTML = '';
      well.className = 'slot-well';
    });
  }

  /** The card standing in a slot, or the flipped one's face. */
  function cardInSlot(slotId) {
    return document.querySelector('#' + slotId + ' .slot-well .card:last-of-type')
      || document.querySelector('#' + slotId + ' .slot-well .face.front .card');
  }

  function slotWell(slotId) {
    return document.querySelector('#' + slotId + ' .slot-well');
  }

  /** Show the ferryman's card back, then turn it over. Resolves when the face is showing. */
  function flipIntoSlot(slotId, card) {
    const well = slotWell(slotId);
    const back = cardElement(card, { faceUp: false });
    const front = cardElement(card, { faceUp: true });
    const flip = document.createElement('div');
    flip.className = 'flip';
    flip.innerHTML = '<div class="flip-inner"><div class="face back"></div><div class="face front"></div></div>';
    flip.querySelector('.face.back').appendChild(back);
    flip.querySelector('.face.front').appendChild(front);
    well.innerHTML = '';
    well.appendChild(flip);
    return new Promise(function (resolve) {
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          flip.querySelector('.flip-inner').classList.add('face-up');
          setTimeout(resolve, 520);
        });
      });
    });
  }

  /** Show the traveler's card standing in its slot. */
  function placeInSlot(slotId, card) {
    const well = slotWell(slotId);
    well.innerHTML = '';
    well.appendChild(cardElement(card, { faceUp: true }));
  }

  /**
   * Move a card's picture from one place on the page to another. `card` is drawn as a copy that
   * starts over `from` and glides to `to`, growing or shrinking to fit. Resolves when it lands.
   */
  function flyCard(card, from, to, lent) {
    const copy = cardElement(card, { faceUp: true, extra: lent ? 'borrowed' : '' });
    copy.style.setProperty('--card-w', from.width.toFixed(1) + 'px');
    copy.style.transition = 'none';
    copy.style.transformOrigin = 'top left';
    copy.style.transform = 'translate(' + from.left.toFixed(1) + 'px,' + from.top.toFixed(1) + 'px) scale(1)';
    document.getElementById('fly-layer').appendChild(copy);
    void copy.offsetWidth;
    copy.style.transition = '';
    copy.style.transform = 'translate(' + to.left.toFixed(1) + 'px,' + to.top.toFixed(1) + 'px) scale(' + (to.width / from.width).toFixed(3) + ')';
    return new Promise(function (resolve) { setTimeout(function () { copy.remove(); resolve(); }, 460); });
  }

  /** A card's box on the page, or null when it is not drawn. */
  function boxOf(element) {
    return element ? element.getBoundingClientRect() : null;
  }

  /** The box a hand's card will occupy: the hand is redrawn with the card hidden, then measured. */
  function hiddenCardBox(draw, container, cardId) {
    draw();
    const el = container.querySelector('[data-id="' + cardId + '"]');
    if (!el) return null;
    el.style.visibility = 'hidden';
    return el.getBoundingClientRect();
  }

  const table = {
    drawStars, cardElement, spokenName, drawHand, drawOpponentHand, drawLamps, drawLog, drawAsh,
    setBanner, clearSlots, cardInSlot, slotWell, flipIntoSlot, placeInSlot, flyCard, boxOf, hiddenCardBox,
  };

  (root.Jiehuo = root.Jiehuo || {}).table = table;
})(typeof window !== 'undefined' ? window : globalThis);
