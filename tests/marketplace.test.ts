import { describe, expect, it, vi, beforeEach } from "vitest";

// Interfaces for type safety
interface ClarityResponse<T> {
  ok: boolean;
  value: T | number; // number for error codes
}

interface SellOrder {
  seller: string;
  amount: number;
  pricePerToken: number;
  expiryBlock: number;
  active: boolean;
  partialFillAllowed: boolean;
}

interface BuyOrder {
  buyer: string;
  amount: number;
  maxPricePerToken: number;
  expiryBlock: number;
  active: boolean;
  partialFillAllowed: boolean;
}

interface Match {
  sellOrderId: number;
  buyOrderId: number;
  amountTraded: number;
  price: number;
  timestamp: number;
  feeCollected: number;
}

interface ContractState {
  paused: boolean;
  admin: string;
  feePercent: number;
  feeRecipient: string;
  orderNonce: number;
  sellOrders: Map<number, SellOrder>;
  buyOrders: Map<number, BuyOrder>;
  matches: Map<number, Match>;
  userNonces: Map<string, number>;
  balances: Map<string, number>; // Mock energy token balances
  stxBalances: Map<string, number>; // Mock STX balances for escrow
  blockHeight: number; // Mock block height
}

// Mock contract implementation
class MarketplaceMock {
  private state: ContractState = {
    paused: false,
    admin: "deployer",
    feePercent: 1, // 1%
    feeRecipient: "deployer",
    orderNonce: 0,
    sellOrders: new Map(),
    buyOrders: new Map(),
    matches: new Map(),
    userNonces: new Map(),
    balances: new Map(), // Energy tokens
    stxBalances: new Map(), // Escrowed STX
    blockHeight: 100, // Starting block
  };

  private ERR_UNAUTHORIZED = 100;
  private ERR_INVALID_AMOUNT = 101;
  private ERR_INVALID_PRICE = 102;
  private ERR_INVALID_ORDER = 103;
  private ERR_ORDER_EXPIRED = 104;
  private ERR_INSUFFICIENT_BALANCE = 105;
  private ERR_PAUSED = 106;
  private ERR_ALREADY_EXISTS = 107;
  private ERR_NOT_FOUND = 108;
  private ERR_INVALID_RECIPIENT = 109;
  private ERR_FEE_TOO_HIGH = 110;
  private ERR_INVALID_PARAM = 111;
  private MAX_ORDER_EXPIRY = 144;
  private MAX_FEE_PERCENT = 5;

  // Helper to set mock block height
  setBlockHeight(height: number) {
    this.state.blockHeight = height;
  }

  pauseContract(caller: string): ClarityResponse<boolean> {
    if (caller !== this.state.admin) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    this.state.paused = true;
    return { ok: true, value: true };
  }

  unpauseContract(caller: string): ClarityResponse<boolean> {
    if (caller !== this.state.admin) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    this.state.paused = false;
    return { ok: true, value: true };
  }

  setFeePercent(caller: string, newFee: number): ClarityResponse<boolean> {
    if (caller !== this.state.admin) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    if (newFee > this.MAX_FEE_PERCENT) {
      return { ok: false, value: this.ERR_FEE_TOO_HIGH };
    }
    this.state.feePercent = newFee;
    return { ok: true, value: true };
  }

  setFeeRecipient(caller: string, newRecipient: string): ClarityResponse<boolean> {
    if (caller !== this.state.admin) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    this.state.feeRecipient = newRecipient;
    return { ok: true, value: true };
  }

  setAdmin(caller: string, newAdmin: string): ClarityResponse<boolean> {
    if (caller !== this.state.admin) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    this.state.admin = newAdmin;
    return { ok: true, value: true };
  }

  createSellOrder(caller: string, amount: number, pricePerToken: number, expiry: number, partialFill: boolean): ClarityResponse<number> {
    if (this.state.paused) {
      return { ok: false, value: this.ERR_PAUSED };
    }
    if (amount <= 0) {
      return { ok: false, value: this.ERR_INVALID_AMOUNT };
    }
    if (pricePerToken <= 0) {
      return { ok: false, value: this.ERR_INVALID_PRICE };
    }
    if (expiry > this.MAX_ORDER_EXPIRY) {
      return { ok: false, value: this.ERR_INVALID_PARAM };
    }
    const callerBalance = this.state.balances.get(caller) ?? 0;
    if (callerBalance < amount) {
      return { ok: false, value: this.ERR_INSUFFICIENT_BALANCE };
    }
    const orderId = this.state.orderNonce + 1;
    const expiryBlock = this.state.blockHeight + expiry;
    this.state.sellOrders.set(orderId, {
      seller: caller,
      amount,
      pricePerToken,
      expiryBlock,
      active: true,
      partialFillAllowed: partialFill,
    });
    this.state.orderNonce = orderId;
    return { ok: true, value: orderId };
  }

  createBuyOrder(caller: string, amount: number, maxPricePerToken: number, expiry: number, partialFill: boolean): ClarityResponse<number> {
    if (this.state.paused) {
      return { ok: false, value: this.ERR_PAUSED };
    }
    if (amount <= 0) {
      return { ok: false, value: this.ERR_INVALID_AMOUNT };
    }
    if (maxPricePerToken <= 0) {
      return { ok: false, value: this.ERR_INVALID_PRICE };
    }
    if (expiry > this.MAX_ORDER_EXPIRY) {
      return { ok: false, value: this.ERR_INVALID_PARAM };
    }
    const totalCost = amount * maxPricePerToken;
    const callerStx = this.state.stxBalances.get(caller) ?? 0;
    if (callerStx < totalCost) {
      return { ok: false, value: this.ERR_INSUFFICIENT_BALANCE };
    }
    // Escrow STX
    this.state.stxBalances.set(caller, callerStx - totalCost);
    this.state.stxBalances.set("contract", (this.state.stxBalances.get("contract") ?? 0) + totalCost);
    const orderId = this.state.orderNonce + 1;
    const expiryBlock = this.state.blockHeight + expiry;
    this.state.buyOrders.set(orderId, {
      buyer: caller,
      amount,
      maxPricePerToken,
      expiryBlock,
      active: true,
      partialFillAllowed: partialFill,
    });
    this.state.orderNonce = orderId;
    return { ok: true, value: orderId };
  }

  cancelOrder(caller: string, orderId: number, isSell: boolean): ClarityResponse<boolean> {
    if (this.state.paused) {
      return { ok: false, value: this.ERR_PAUSED };
    }
    if (isSell) {
      const order = this.state.sellOrders.get(orderId);
      if (!order) {
        return { ok: false, value: this.ERR_NOT_FOUND };
      }
      if (order.seller !== caller) {
        return { ok: false, value: this.ERR_UNAUTHORIZED };
      }
      if (!order.active) {
        return { ok: false, value: this.ERR_INVALID_ORDER };
      }
      order.active = false;
      this.state.sellOrders.set(orderId, order);
      return { ok: true, value: true };
    } else {
      const order = this.state.buyOrders.get(orderId);
      if (!order) {
        return { ok: false, value: this.ERR_NOT_FOUND };
      }
      if (order.buyer !== caller) {
        return { ok: false, value: this.ERR_UNAUTHORIZED };
      }
      if (!order.active) {
        return { ok: false, value: this.ERR_INVALID_ORDER };
      }
      // Refund STX
      const refund = order.amount * order.maxPricePerToken;
      this.state.stxBalances.set("contract", (this.state.stxBalances.get("contract") ?? 0) - refund);
      this.state.stxBalances.set(caller, (this.state.stxBalances.get(caller) ?? 0) + refund);
      order.active = false;
      this.state.buyOrders.set(orderId, order);
      return { ok: true, value: true };
    }
  }

  matchOrders(caller: string, sellId: number, buyId: number, tradeAmount: number): ClarityResponse<number> {
    if (this.state.paused) {
      return { ok: false, value: this.ERR_PAUSED };
    }
    const sellOrder = this.state.sellOrders.get(sellId);
    const buyOrder = this.state.buyOrders.get(buyId);
    if (!sellOrder || !buyOrder) {
      return { ok: false, value: this.ERR_NOT_FOUND };
    }
    if (!sellOrder.active || !buyOrder.active) {
      return { ok: false, value: this.ERR_INVALID_ORDER };
    }
    if (this.state.blockHeight > sellOrder.expiryBlock || this.state.blockHeight > buyOrder.expiryBlock) {
      return { ok: false, value: this.ERR_ORDER_EXPIRED };
    }
    if (tradeAmount > sellOrder.amount || tradeAmount > buyOrder.amount) {
      return { ok: false, value: this.ERR_INVALID_AMOUNT };
    }
    if (sellOrder.pricePerToken > buyOrder.maxPricePerToken) {
      return { ok: false, value: this.ERR_INVALID_PRICE };
    }
    if (!sellOrder.partialFillAllowed && tradeAmount !== sellOrder.amount) {
      return { ok: false, value: this.ERR_INVALID_PARAM };
    }
    if (!buyOrder.partialFillAllowed && tradeAmount !== buyOrder.amount) {
      return { ok: false, value: this.ERR_INVALID_PARAM };
    }
    // Execute trade
    const price = sellOrder.pricePerToken;
    const totalCost = tradeAmount * price;
    const fee = (totalCost * this.state.feePercent) / 100;
    const netToSeller = totalCost - fee;
    // Transfer tokens
    this.state.balances.set(sellOrder.seller, (this.state.balances.get(sellOrder.seller) ?? 0) - tradeAmount);
    this.state.balances.set(buyOrder.buyer, (this.state.balances.get(buyOrder.buyer) ?? 0) + tradeAmount);
    // Transfer STX
    this.state.stxBalances.set("contract", (this.state.stxBalances.get("contract") ?? 0) - totalCost);
    this.state.stxBalances.set(sellOrder.seller, (this.state.stxBalances.get(sellOrder.seller) ?? 0) + netToSeller);
    this.state.stxBalances.set(this.state.feeRecipient, (this.state.stxBalances.get(this.state.feeRecipient) ?? 0) + fee);
    // Update orders
    sellOrder.amount -= tradeAmount;
    buyOrder.amount -= tradeAmount;
    if (sellOrder.amount === 0) sellOrder.active = false;
    if (buyOrder.amount === 0) buyOrder.active = false;
    this.state.sellOrders.set(sellId, sellOrder);
    this.state.buyOrders.set(buyId, buyOrder);
    // Record match
    const matchId = this.state.orderNonce + 1;
    this.state.matches.set(matchId, {
      sellOrderId: sellId,
      buyOrderId: buyId,
      amountTraded: tradeAmount,
      price,
      timestamp: this.state.blockHeight,
      feeCollected: fee,
    });
    this.state.orderNonce = matchId;
    return { ok: true, value: matchId };
  }

  getSellOrder(orderId: number): ClarityResponse<SellOrder | null> {
    return { ok: true, value: this.state.sellOrders.get(orderId) ?? null };
  }

  getBuyOrder(orderId: number): ClarityResponse<BuyOrder | null> {
    return { ok: true, value: this.state.buyOrders.get(orderId) ?? null };
  }

  getMatch(matchId: number): ClarityResponse<Match | null> {
    return { ok: true, value: this.state.matches.get(matchId) ?? null };
  }

  getFeePercent(): ClarityResponse<number> {
    return { ok: true, value: this.state.feePercent };
  }

  isPaused(): ClarityResponse<boolean> {
    return { ok: true, value: this.state.paused };
  }

  // Mock balance getter
  getBalance(account: string): ClarityResponse<number> {
    return { ok: true, value: this.state.balances.get(account) ?? 0 };
  }
}

// Test setup
const accounts = {
  deployer: "deployer",
  seller: "wallet_1",
  buyer: "wallet_2",
  other: "wallet_3",
};

describe("Marketplace Contract", () => {
  let contract: MarketplaceMock;
  beforeEach(() => {
    contract = new MarketplaceMock();
    // Set initial balances
    contract["state"].balances.set(accounts.seller, 10000); // Energy tokens
    contract["state"].stxBalances.set(accounts.buyer, 1000000); // STX
    vi.resetAllMocks();
  });

  it("should initialize with correct defaults", () => {
    expect(contract.isPaused()).toEqual({ ok: true, value: false });
    expect(contract.getFeePercent()).toEqual({ ok: true, value: 1 });
  });

  it("should allow admin to pause and unpause", () => {
    const pause = contract.pauseContract(accounts.deployer);
    expect(pause).toEqual({ ok: true, value: true });
    expect(contract.isPaused()).toEqual({ ok: true, value: true });

    const unpause = contract.unpauseContract(accounts.deployer);
    expect(unpause).toEqual({ ok: true, value: true });
    expect(contract.isPaused()).toEqual({ ok: true, value: false });
  });

  it("should prevent non-admin from pausing", () => {
    const pause = contract.pauseContract(accounts.other);
    expect(pause).toEqual({ ok: false, value: 100 });
  });

  it("should allow creating sell order", () => {
    const create = contract.createSellOrder(accounts.seller, 100, 10, 50, true);
    expect(create).toEqual({ ok: true, value: 1 });
    const order = contract.getSellOrder(1);
    expect(order).toEqual({
      ok: true,
      value: expect.objectContaining({
        seller: accounts.seller,
        amount: 100,
        pricePerToken: 10,
        partialFillAllowed: true,
        active: true,
      }),
    });
  });

  it("should prevent sell order with insufficient balance", () => {
    const create = contract.createSellOrder(accounts.seller, 20000, 10, 50, true);
    expect(create).toEqual({ ok: false, value: 105 });
  });

  it("should allow creating buy order", () => {
    const create = contract.createBuyOrder(accounts.buyer, 100, 15, 50, true);
    expect(create).toEqual({ ok: true, value: 1 });
    const order = contract.getBuyOrder(1);
    expect(order).toEqual({
      ok: true,
      value: expect.objectContaining({
        buyer: accounts.buyer,
        amount: 100,
        maxPricePerToken: 15,
        partialFillAllowed: true,
        active: true,
      }),
    });
    // Check escrow
    expect(contract["state"].stxBalances.get(accounts.buyer)).toBe(1000000 - 1500);
  });

  it("should prevent buy order with insufficient STX", () => {
    const create = contract.createBuyOrder(accounts.buyer, 100000, 15, 50, true);
    expect(create).toEqual({ ok: false, value: 105 });
  });

  it("should allow canceling sell order", () => {
    contract.createSellOrder(accounts.seller, 100, 10, 50, true);
    const cancel = contract.cancelOrder(accounts.seller, 1, true);
    expect(cancel).toEqual({ ok: true, value: true });
    const order = contract.getSellOrder(1);
    expect(order.value?.active).toBe(false);
  });

  it("should allow canceling buy order and refund", () => {
    contract.createBuyOrder(accounts.buyer, 100, 15, 50, true);
    const initialStx = contract["state"].stxBalances.get(accounts.buyer);
    const cancel = contract.cancelOrder(accounts.buyer, 1, false);
    expect(cancel).toEqual({ ok: true, value: true });
    const order = contract.getBuyOrder(1);
    expect(order.value?.active).toBe(false);
    expect(contract["state"].stxBalances.get(accounts.buyer)).toBe(initialStx! + 1500);
  });

  it("should prevent canceling other's order", () => {
    contract.createSellOrder(accounts.seller, 100, 10, 50, true);
    const cancel = contract.cancelOrder(accounts.other, 1, true);
    expect(cancel).toEqual({ ok: false, value: 100 });
  });
});