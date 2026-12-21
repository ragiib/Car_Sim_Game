// Dialogue UI controller with canvas portrait, friendship tracking, gifts, and shop links.

import { buildDialogueTree, NAMED_NPCS, AMBIENT_LINES } from './data/dialogues.js';
import { ITEMS } from './data/items.js';
import { renderNpcPortrait } from './npc.js';

export class DialogueSystem {
  constructor(economy, onAction, onSpeak) {
    this.economy = economy;
    this.onAction = onAction;
    this.onSpeak = onSpeak;
    this.activeNpc = null;
    this.tree = null;
    this.nodeKey = 'root';

    this.el = document.getElementById('dialogue-overlay');
    this.nameEl = document.getElementById('dlg-name');
    this.roleEl = document.getElementById('dlg-role');
    this.friendEl = document.getElementById('dlg-friend');
    this.textEl = document.getElementById('dlg-text');
    this.choicesEl = document.getElementById('dlg-choices');
    this.portraitCanvas = document.getElementById('dlg-portrait');
  }

  get isOpen() {
    return Boolean(this.activeNpc);
  }

  open(npc, hour, rainAmount) {
    this.activeNpc = npc;
    const giftSlot = this.economy.inventory.find((s) => ITEMS[s.id]?.effect?.gift);
    const ctx = {
      hour,
      rain: rainAmount,
      friendship: this.economy.friendships[npc.id] || 0,
      giftItemId: giftSlot?.id || null,
      giftName: giftSlot ? ITEMS[giftSlot.id].name : '',
    };

    if (npc.named && NAMED_NPCS[npc.id]) {
      this.tree = buildDialogueTree(npc.id, ctx);
    } else {
      const line = AMBIENT_LINES[Math.floor(Math.random() * AMBIENT_LINES.length)];
      this.tree = {
        root: {
          text: line,
          choices: [
            { label: 'Need a ride? (Start Taxi Job)', action: 'taxi_ride' },
            { label: 'Nice chatting!', action: 'close' },
          ],
        },
      };
    }

    this.nodeKey = 'root';
    this.nameEl.textContent = npc.name;
    this.roleEl.textContent = npc.role;
    renderNpcPortrait(this.portraitCanvas, npc.look);
    this.el.classList.remove('hidden');
    this._renderNode();
  }

  _renderNode() {
    const node = this.tree?.[this.nodeKey];
    if (!node) { this.close(); return; }
    const f = this.economy.friendships[this.activeNpc.id] || 0;
    this.friendEl.textContent = this.activeNpc.named ? `Friendship ${f}/100` : '';
    this.textEl.textContent = node.text;
    this.choicesEl.innerHTML = '';
    if (this.onSpeak) this.onSpeak(this.activeNpc.named ? 1.0 : 1.15);

    for (const c of node.choices) {
      const btn = document.createElement('button');
      btn.className = 'dlg-choice-btn';
      btn.textContent = c.label;
      btn.addEventListener('click', () => this._handleChoice(c));
      this.choicesEl.appendChild(btn);
    }
  }

  _handleChoice(c) {
    const npc = this.activeNpc;
    if (c.action === 'close') { this.close(); return; }
    if (c.action === 'root') { this.nodeKey = 'root'; this._renderNode(); return; }
    if (c.action === 'say') { this.nodeKey = c.next; this._renderNode(); return; }
    if (c.action === 'chat_boost') {
      this.economy.addFriendship(npc.id, 6);
      this.onAction('toast', `${npc.name}: +6 Friendship`);
      this.close();
      return;
    }
    if (c.action === 'give_gift') {
      const gift = ITEMS[c.itemId];
      if (gift && this.economy.removeItem(c.itemId, 1)) {
        const gain = gift.effect?.gift || 15;
        this.economy.addFriendship(npc.id, gain);
        this.onAction('toast', `Gave ${gift.name} (+${gain} Friendship!)`);
      }
      this.close();
      return;
    }
    if (c.action === 'open_shop') {
      this.close();
      this.onAction('open_shop', c.shopId);
      return;
    }
    if (c.action === 'offer_job') {
      this.close();
      this.onAction('offer_job', npc.id);
      return;
    }
    if (c.action === 'taxi_ride') {
      this.close();
      this.onAction('start_taxi', npc);
      return;
    }
  }

  close() {
    this.activeNpc = null;
    this.tree = null;
    this.el.classList.add('hidden');
    if (this.onAction) this.onAction('dialogue_closed');
  }
}
