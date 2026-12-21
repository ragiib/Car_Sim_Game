// Mouse-driven UI panels: Shop (Buy/Sell/Cart), Garage & Dealership, Bank/ATM,
// Inventory & Hotbar, Phone (N), and Job Journal.

import { ITEMS, drawItemIcon } from './data/items.js';
import { SHOP_DEFS, CAR_UPGRADES, DEALERSHIP_CARS } from './data/shops.js';
import { JOB_TEMPLATES } from './jobs.js';

export class UIPanels {
  constructor(economy, jobs, callbacks) {
    this.economy = economy;
    this.jobs = jobs;
    this.cb = callbacks;
    this.activePanel = null; // null | 'shop' | 'inventory' | 'phone' | 'journal'
    this.activeShop = null;
    this.shopTab = 'buy';
    this.cart = new Map();

    this.el = {
      shopOverlay: document.getElementById('shop-overlay'),
      shopTitle: document.getElementById('shop-title'),
      shopTabs: document.getElementById('shop-tabs'),
      shopList: document.getElementById('shop-list'),
      shopTotal: document.getElementById('shop-total'),
      shopError: document.getElementById('shop-error'),
      shopBuyBtn: document.getElementById('shop-buy-btn'),
      shopCloseBtn: document.getElementById('shop-close-btn'),

      invOverlay: document.getElementById('inv-overlay'),
      invList: document.getElementById('inv-list'),
      invCloseBtn: document.getElementById('inv-close-btn'),
      hotbar: document.getElementById('hotbar'),

      phoneOverlay: document.getElementById('phone-overlay'),
      phoneBody: document.getElementById('phone-body'),
      phoneCloseBtn: document.getElementById('phone-close-btn'),

      moneyPill: document.getElementById('hud-money'),
      questText: document.getElementById('hud-quest-text'),
    };

    this.el.shopCloseBtn.addEventListener('click', () => this.closeAll());
    this.el.invCloseBtn.addEventListener('click', () => this.closeAll());
    this.el.phoneCloseBtn.addEventListener('click', () => this.closeAll());
    this.el.shopBuyBtn.addEventListener('click', () => this._checkoutCart());
    this.renderHotbar();
  }

  get isOpen() {
    return Boolean(this.activePanel);
  }

  closeAll() {
    this.activePanel = null;
    this.activeShop = null;
    this.cart.clear();
    this.el.shopOverlay.classList.add('hidden');
    this.el.invOverlay.classList.add('hidden');
    this.el.phoneOverlay.classList.add('hidden');
    if (this.cb.onClose) this.cb.onClose();
  }

  openShop(shopId) {
    const def = SHOP_DEFS.find((s) => s.id === shopId);
    if (!def) return;
    this.activePanel = 'shop';
    this.activeShop = def;
    this.cart.clear();
    this.shopTab = def.kind === 'bank' ? 'bank' : def.kind === 'garage' ? 'upgrades' : 'buy';
    this.el.shopTitle.textContent = `${def.icon} ${def.name} ($${this.economy.money})`;
    this.el.shopError.textContent = '';
    this.el.shopOverlay.classList.remove('hidden');
    this._renderShopTabs();
    this._renderShopBody();
  }

  _renderShopTabs() {
    const def = this.activeShop;
    const tabs = [];
    if (def.kind === 'bank') {
      tabs.push(['bank', 'Bank / ATM']);
    } else if (def.kind === 'garage') {
      tabs.push(['upgrades', 'Upgrades'], ['cars', 'Dealership'], ['buy', 'Parts'], ['sell', 'Sell']);
    } else {
      tabs.push(['buy', 'Buy']);
      if (def.canSell) tabs.push(['sell', 'Sell']);
    }
    this.el.shopTabs.innerHTML = '';
    for (const [key, label] of tabs) {
      const btn = document.createElement('button');
      btn.className = `tab-btn${this.shopTab === key ? ' active' : ''}`;
      btn.textContent = label;
      btn.addEventListener('click', () => {
        this.shopTab = key;
        this.cart.clear();
        this.el.shopError.textContent = '';
        this._renderShopTabs();
        this._renderShopBody();
      });
      this.el.shopTabs.appendChild(btn);
    }
  }

  _renderShopBody() {
    const def = this.activeShop;
    const disc = 1 - this.economy.getDiscount(def.npcId);
    this.el.shopTitle.textContent = `${def.icon} ${def.name} · Cash: $${this.economy.money}`;
    this.el.shopList.innerHTML = '';
    this.el.shopBuyBtn.style.display = this.shopTab === 'buy' ? 'inline-block' : 'none';
    this.el.shopTotal.textContent = '';

    if (this.shopTab === 'bank') {
      const row = document.createElement('div');
      row.className = 'shop-row';
      row.innerHTML = `<div class="shop-info"><strong>Bank Balance: $${this.economy.bank}</strong><small>Cash on hand: $${this.economy.money}</small></div>`;
      this.el.shopList.appendChild(row);
      for (const amt of [50, 100, 250]) {
        const dRow = document.createElement('div');
        dRow.className = 'shop-row';
        dRow.innerHTML = `<div class="shop-info"><strong>$${amt} Transaction</strong></div>`;
        const bDep = document.createElement('button');
        bDep.className = 'tab-btn'; bDep.textContent = `Deposit $${amt}`;
        bDep.onclick = () => { if (!this.economy.deposit(amt)) this.el.shopError.textContent = 'Not enough cash'; else { this.el.shopError.textContent = ''; this._renderShopBody(); } };
        const bWdr = document.createElement('button');
        bWdr.className = 'tab-btn'; bWdr.textContent = `Withdraw $${amt}`;
        bWdr.onclick = () => { if (!this.economy.withdraw(amt)) this.el.shopError.textContent = 'Not enough in bank'; else { this.el.shopError.textContent = ''; this._renderShopBody(); } };
        dRow.append(bDep, bWdr);
        this.el.shopList.appendChild(dRow);
      }
      return;
    }

    if (this.shopTab === 'upgrades') {
      for (const up of CAR_UPGRADES) {
        const owned = this.economy.ownedUpgrades.includes(up.id);
        const row = document.createElement('div');
        row.className = 'shop-row';
        row.innerHTML = `<div class="shop-info"><strong>${up.name}</strong><small>${up.desc}</small></div><div class="shop-price">${owned ? 'OWNED' : '$' + up.price}</div>`;
        if (!owned) {
          const btn = document.createElement('button');
          btn.className = 'tab-btn active'; btn.textContent = 'Install';
          btn.onclick = () => {
            if (this.economy.money < up.price) { this.el.shopError.textContent = 'Not enough money'; return; }
            this.economy.money -= up.price;
            this.economy.ownedUpgrades.push(up.id);
            this.economy.addFriendship(def.npcId, 10);
            if (this.cb.onCarUpgrade) this.cb.onCarUpgrade();
            this._renderShopBody();
          };
          row.appendChild(btn);
        }
        this.el.shopList.appendChild(row);
      }
      return;
    }

    if (this.shopTab === 'cars') {
      for (const carDef of DEALERSHIP_CARS) {
        const owned = this.economy.ownedCars.includes(carDef.id);
        const active = this.economy.activeCarId === carDef.id;
        const row = document.createElement('div');
        row.className = 'shop-row';
        row.innerHTML = `<div class="shop-info"><strong>${carDef.name}</strong><small>${carDef.desc}</small></div><div class="shop-price">${owned ? (active ? 'ACTIVE' : 'OWNED') : '$' + carDef.price}</div>`;
        const btn = document.createElement('button');
        btn.className = 'tab-btn active';
        btn.textContent = active ? 'Selected' : owned ? 'Drive' : 'Buy';
        btn.disabled = active;
        btn.onclick = () => {
          if (!owned) {
            if (this.economy.money < carDef.price) { this.el.shopError.textContent = 'Not enough money'; return; }
            this.economy.money -= carDef.price;
            this.economy.ownedCars.push(carDef.id);
          }
          this.economy.activeCarId = carDef.id;
          if (this.cb.onCarUpgrade) this.cb.onCarUpgrade(carDef);
          this._renderShopBody();
        };
        row.appendChild(btn);
        this.el.shopList.appendChild(row);
      }
      return;
    }

    if (this.shopTab === 'sell') {
      const sellable = this.economy.inventory.filter((s) => (ITEMS[s.id]?.sell || 0) > 0);
      if (sellable.length === 0) {
        this.el.shopList.innerHTML = '<div class="shop-row"><div class="shop-info">Nothing sellable in inventory.</div></div>';
        return;
      }
      for (const slot of sellable) {
        const item = ITEMS[slot.id];
        const row = document.createElement('div');
        row.className = 'shop-row';
        const ic = document.createElement('canvas'); ic.width = 48; ic.height = 48; drawItemIcon(ic, slot.id);
        row.appendChild(ic);
        row.insertAdjacentHTML('beforeend', `<div class="shop-info"><strong>${item.name} ×${slot.qty}</strong><small>${item.desc}</small></div><div class="shop-price">+$${item.sell}</div>`);
        const btn = document.createElement('button');
        btn.className = 'tab-btn'; btn.textContent = 'Sell 1';
        btn.onclick = () => { this.economy.sellItem(slot.id, 1); this.renderHotbar(); this._renderShopBody(); };
        row.appendChild(btn);
        this.el.shopList.appendChild(row);
      }
      return;
    }

    // Buy tab with quantity +/- & cart total
    let total = 0;
    for (const id of def.stock) {
      const item = ITEMS[id];
      if (!item) continue;
      const unitPrice = Math.round(item.price * disc);
      const q = this.cart.get(id) || 0;
      total += q * unitPrice;

      const row = document.createElement('div');
      row.className = 'shop-row';
      const ic = document.createElement('canvas'); ic.width = 48; ic.height = 48; drawItemIcon(ic, id);
      row.appendChild(ic);
      row.insertAdjacentHTML('beforeend', `<div class="shop-info"><strong>${item.name}</strong><small>${item.desc}</small></div><div class="shop-price">$${unitPrice}</div>`);

      const mBtn = document.createElement('button'); mBtn.className = 'qty-btn'; mBtn.textContent = '-';
      const qSpan = document.createElement('span'); qSpan.textContent = String(q); qSpan.style.minWidth = '18px'; qSpan.style.textAlign = 'center';
      const pBtn = document.createElement('button'); pBtn.className = 'qty-btn'; pBtn.textContent = '+';
      mBtn.onclick = () => { if (q > 0) this.cart.set(id, q - 1); this._renderShopBody(); };
      pBtn.onclick = () => { this.cart.set(id, q + 1); this._renderShopBody(); };
      row.append(mBtn, qSpan, pBtn);
      this.el.shopList.appendChild(row);
    }
    this.el.shopTotal.textContent = `Cart Total: $${total}`;
  }

  _checkoutCart() {
    if (!this.activeShop) return;
    let total = 0;
    const disc = 1 - this.economy.getDiscount(this.activeShop.npcId);
    for (const [id, q] of this.cart.entries()) {
      if (q > 0) total += Math.round(ITEMS[id].price * q * disc);
    }
    if (total <= 0) return;
    if (this.economy.money < total) {
      this.el.shopError.textContent = 'Not enough money!';
      return;
    }
    for (const [id, q] of this.cart.entries()) {
      if (q > 0) this.economy.buyItem(id, q, this.activeShop.npcId);
    }
    this.cart.clear();
    this.el.shopError.textContent = '';
    this.renderHotbar();
    this._renderShopBody();
    if (this.cb.onToast) this.cb.onToast('PURCHASE COMPLETE');
  }

  openInventory() {
    this.activePanel = 'inventory';
    this.el.invOverlay.classList.remove('hidden');
    this._renderInventory();
  }

  _renderInventory() {
    this.el.invList.innerHTML = '';
    if (this.economy.inventory.length === 0) {
      this.el.invList.innerHTML = '<div class="shop-row"><div class="shop-info">Inventory is empty.</div></div>';
      return;
    }
    for (const slot of this.economy.inventory) {
      const item = ITEMS[slot.id];
      if (!item) continue;
      const row = document.createElement('div');
      row.className = 'shop-row';
      const ic = document.createElement('canvas'); ic.width = 48; ic.height = 48; drawItemIcon(ic, slot.id);
      row.appendChild(ic);
      row.insertAdjacentHTML('beforeend', `<div class="shop-info"><strong>${item.name} ×${slot.qty}</strong><small>${item.desc}</small></div>`);
      const useBtn = document.createElement('button');
      useBtn.className = 'tab-btn active'; useBtn.textContent = item.outfit ? 'Wear' : 'Use';
      useBtn.onclick = () => {
        const res = this.economy.useItem(slot.id, {
          onOutfit: (o) => this.cb.onOutfit && this.cb.onOutfit(o),
          refuel: (amt) => this.cb.onRefuel && this.cb.onRefuel(amt),
        });
        if (this.cb.onToast) this.cb.onToast(res.msg);
        this.renderHotbar();
        this._renderInventory();
      };
      row.appendChild(useBtn);
      this.el.invList.appendChild(row);
    }
  }

  renderHotbar() {
    this.el.hotbar.innerHTML = '';
    for (let i = 0; i < 5; i++) {
      const slot = this.economy.inventory[i];
      const div = document.createElement('div');
      div.className = `hotbar-slot${i === this.economy.hotbarIndex ? ' active' : ''}`;
      if (slot) {
        const c = document.createElement('canvas'); c.width = 52; c.height = 52; drawItemIcon(c, slot.id);
        div.appendChild(c);
        div.insertAdjacentHTML('beforeend', `<span class="hotbar-qty">${slot.qty}</span>`);
      }
      this.el.hotbar.appendChild(div);
    }
  }

  openPhone() {
    this.activePanel = 'phone';
    this.el.phoneOverlay.classList.remove('hidden');
    this._renderPhoneHome();
  }

  _renderPhoneHome() {
    const b = this.el.phoneBody;
    b.innerHTML = `<div class="phone-grid">
      <button class="phone-app-btn" id="ph-map">🗺 MAP</button>
      <button class="phone-app-btn" id="ph-jobs">📋 JOBS</button>
      <button class="phone-app-btn" id="ph-call">🚗 CALL CAR ($20)</button>
      <button class="phone-app-btn" id="ph-food">🍔 ORDER FOOD ($18)</button>
      <button class="phone-app-btn" id="ph-rain">🌧 TOGGLE RAIN</button>
      <button class="phone-app-btn" id="ph-fog">🌫 TOGGLE FOG</button>
    </div>`;
    b.querySelector('#ph-map').onclick = () => { this.closeAll(); this.cb.onOpenMap(); };
    b.querySelector('#ph-jobs').onclick = () => this._renderPhoneJobs();
    b.querySelector('#ph-call').onclick = () => { this.closeAll(); this.cb.onCallCar(); };
    b.querySelector('#ph-food').onclick = () => {
      if (this.economy.money < 18) { this.cb.onToast('NEED $18 FOR DELIVERY'); return; }
      this.economy.money -= 18;
      this.economy.addItem('burger', 1);
      this.renderHotbar();
      this.cb.onToast('HORIZON BURGER DELIVERED!');
    };
    b.querySelector('#ph-rain').onclick = () => this.cb.onToggleRain();
    b.querySelector('#ph-fog').onclick = () => this.cb.onToggleFog();
  }

  _renderPhoneJobs() {
    const b = this.el.phoneBody;
    b.innerHTML = `<div class="shop-list"></div>`;
    const list = b.querySelector('.shop-list');
    for (const j of JOB_TEMPLATES) {
      const done = this.jobs.completedJobs.includes(j.id);
      const row = document.createElement('div');
      row.className = 'shop-row';
      row.innerHTML = `<div class="shop-info"><strong>${j.title}</strong><small>$${j.pay} · ${done ? 'Completed' : j.type}</small></div>`;
      const btn = document.createElement('button');
      btn.className = 'tab-btn active'; btn.textContent = 'Go';
      btn.onclick = () => { this.jobs.startJob(j.id); this.closeAll(); };
      row.appendChild(btn);
      list.appendChild(row);
    }
    const back = document.createElement('button');
    back.className = 'tab-btn'; back.textContent = '← Home'; back.style.marginTop = '8px';
    back.onclick = () => this._renderPhoneHome();
    b.appendChild(back);
  }

  updateHud() {
    this.el.moneyPill.textContent = `$${this.economy.money}`;
    const j = this.jobs.activeJob;
    this.el.questText.textContent = j
      ? `${j.title} (${Math.max(0, Math.round(j.timer))}s)`
      : `Collectibles: ${this.economy.collectedIds.length}/6 · Press N for Jobs`;
  }
}
