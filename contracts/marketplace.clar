;; Marketplace Smart Contract for Neighborhood Solar Energy Sharing
;; Core contract for trading energy tokens (kWh) in a decentralized marketplace.
;; Handles sell/buy orders, matching, token transfers, STX payments, fees, and cancellations.
;; Integrates with EnergyToken (SIP-010), UserRegistry, PaymentEscrow, and Governance.

;; Constants
(define-constant ERR-UNAUTHORIZED u100)
(define-constant ERR-INVALID-AMOUNT u101)
(define-constant ERR-INVALID-PRICE u102)
(define-constant ERR-INVALID-ORDER u103)
(define-constant ERR-ORDER-EXPIRED u104)
(define-constant ERR-INSUFFICIENT-BALANCE u105)
(define-constant ERR-PAUSED u106)
(define-constant ERR-ALREADY-EXISTS u107)
(define-constant ERR-NOT-FOUND u108)
(define-constant ERR-INVALID-RECIPIENT u109)
(define-constant ERR-FEE-TOO-HIGH u110)
(define-constant ERR-INVALID-PARAM u111)
(define-constant ERR-ESCROW-FAIL u112)
(define-constant ERR-TRANSFER-FAIL u113)
(define-constant ERR-MATCH-FAIL u114)
(define-constant MAX-ORDER-EXPIRY u144) ;; ~24 hours in blocks
(define-constant DEFAULT-FEE-PERCENT u1) ;; 1% fee
(define-constant MAX-FEE-PERCENT u5) ;; Max 5% fee
(define-constant CONTRACT-ADDRESS (as-contract tx-sender)) ;; Contract's own principal

;; Data Variables
(define-data-var contract-paused bool false)
(define-data-var admin principal tx-sender)
(define-data-var fee-percent uint DEFAULT-FEE-PERCENT)
(define-data-var fee-recipient principal tx-sender)
(define-data-var order-nonce uint u0)

;; Data Maps
(define-map sell-orders
  { order-id: uint }
  {
    seller: principal,
    amount: uint, ;; Tokens available
    price-per-token: uint, ;; STX per token
    expiry-block: uint,
    active: bool,
    partial-fill-allowed: bool
  }
)

(define-map buy-orders
  { order-id: uint }
  {
    buyer: principal,
    amount: uint, ;; Tokens desired
    max-price-per-token: uint, ;; Max STX per token
    expiry-block: uint,
    active: bool,
    partial-fill-allowed: bool
  }
)

(define-map matches
  { match-id: uint }
  {
    sell-order-id: uint,
    buy-order-id: uint,
    amount-traded: uint,
    price: uint, ;; Actual trade price
    timestamp: uint,
    fee-collected: uint
  }
)

(define-map user-nonces { user: principal } { nonce: uint })

;; Private Functions
(define-private (is-admin (caller principal))
  (is-eq caller (var-get admin))
)

(define-private (is-registered-user (user principal))
  ;; Replace with: (contract-call? 'SP...UserRegistry is-registered user)
  (ok true) ;; Mock for testing
)

(define-private (transfer-tokens (token-contract principal) (amount uint) (from principal) (to principal))
  ;; Replace with: (contract-call? token-contract transfer amount from to none)
  (asserts! (not (is-eq to CONTRACT-ADDRESS)) (err ERR-INVALID-RECIPIENT))
  (ok true) ;; Mock SIP-010 transfer
)

(define-private (escrow-stx (escrow-contract principal) (amount uint) (payer principal) (recipient principal))
  ;; Replace with: (contract-call? 'SP...PaymentEscrow escrow-stx amount payer recipient)
  (asserts! (> amount u0) (err ERR-INVALID-AMOUNT))
  (ok true) ;; Mock escrow
)

(define-private (calculate-fee (amount uint) (price uint))
  (let ((total-cost (* amount price)))
    (/ (* total-cost (var-get fee-percent)) u100)
  )
)

(define-private (increment-nonce (user principal))
  (let ((current-nonce (default-to u0 (get nonce (map-get? user-nonces {user: user})))))
    (map-set user-nonces {user: user} {nonce: (+ current-nonce u1)})
    (+ current-nonce u1)
  )
)

;; Public Functions
(define-public (pause-contract)
  (begin
    (asserts! (is-admin tx-sender) (err ERR-UNAUTHORIZED))
    (var-set contract-paused true)
    (ok true)
  )
)

(define-public (unpause-contract)
  (begin
    (asserts! (is-admin tx-sender) (err ERR-UNAUTHORIZED))
    (var-set contract-paused false)
    (ok true)
  )
)

(define-public (set-fee-percent (new-fee uint))
  (begin
    (asserts! (is-admin tx-sender) (err ERR-UNAUTHORIZED))
    (asserts! (<= new-fee MAX-FEE-PERCENT) (err ERR-FEE-TOO-HIGH))
    (asserts! (> new-fee u0) (err ERR-INVALID-PARAM))
    (var-set fee-percent new-fee)
    (ok true)
  )
)

(define-public (set-fee-recipient (new-recipient principal))
  (begin
    (asserts! (is-admin tx-sender) (err ERR-UNAUTHORIZED))
    (asserts! (not (is-eq new-recipient CONTRACT-ADDRESS)) (err ERR-INVALID-RECIPIENT))
    (var-set fee-recipient new-recipient)
    (ok true)
  )
)

(define-public (set-admin (new-admin principal))
  (begin
    (asserts! (is-admin tx-sender) (err ERR-UNAUTHORIZED))
    (asserts! (not (is-eq new-admin CONTRACT-ADDRESS)) (err ERR-INVALID-RECIPIENT))
    (var-set admin new-admin)
    (ok true)
  )
)

(define-public (create-sell-order (amount uint) (price-per-token uint) (expiry uint) (partial-fill bool))
  (let
    (
      (order-id (+ (var-get order-nonce) u1))
      (expiry-block (+ block-height expiry))
    )
    (asserts! (not (var-get contract-paused)) (err ERR-PAUSED))
    (asserts! (> amount u0) (err ERR-INVALID-AMOUNT))
    (asserts! (> price-per-token u0) (err ERR-INVALID-PRICE))
    (asserts! (<= expiry MAX-ORDER-EXPIRY) (err ERR-INVALID-PARAM))
    (asserts! (> expiry u0) (err ERR-INVALID-PARAM))
    (try! (is-registered-user tx-sender))
    (asserts! (>= (try! (get-balance tx-sender)) amount) (err ERR-INSUFFICIENT-BALANCE))
    (map-set sell-orders {order-id: order-id}
      {
        seller: tx-sender,
        amount: amount,
        price-per-token: price-per-token,
        expiry-block: expiry-block,
        active: true,
        partial-fill-allowed: partial-fill
      }
    )
    (var-set order-nonce order-id)
    (ok order-id)
  )
)

(define-public (create-buy-order (amount uint) (max-price-per-token uint) (expiry uint) (partial-fill bool))
  (let
    (
      (order-id (+ (var-get order-nonce) u1))
      (expiry-block (+ block-height expiry))
      (total-cost (* amount max-price-per-token))
    )
    (asserts! (not (var-get contract-paused)) (err ERR-PAUSED))
    (asserts! (> amount u0) (err ERR-INVALID-AMOUNT))
    (asserts! (> max-price-per-token u0) (err ERR-INVALID-PRICE))
    (asserts! (<= expiry MAX-ORDER-EXPIRY) (err ERR-INVALID-PARAM))
    (asserts! (> expiry u0) (err ERR-INVALID-PARAM))
    (try! (is-registered-user tx-sender))
    (try! (as-contract (stx-transfer? total-cost tx-sender CONTRACT-ADDRESS)))
    (map-set buy-orders {order-id: order-id}
      {
        buyer: tx-sender,
        amount: amount,
        max-price-per-token: max-price-per-token,
        expiry-block: expiry-block,
        active: true,
        partial-fill-allowed: partial-fill
      }
    )
    (var-set order-nonce order-id)
    (ok order-id)
  )
)

(define-public (cancel-order (order-id uint) (is-sell bool))
  (begin
    (asserts! (not (var-get contract-paused)) (err ERR-PAUSED))
    (asserts! (> order-id u0) (err ERR-INVALID-ORDER))
    (if is-sell
      (let ((order (unwrap! (map-get? sell-orders {order-id: order-id}) (err ERR-NOT-FOUND))))
        (asserts! (is-eq (get seller order) tx-sender) (err ERR-UNAUTHORIZED))
        (asserts! (get active order) (err ERR-INVALID-ORDER))
        (map-set sell-orders {order-id: order-id} (merge order {active: false}))
        (ok true)
      )
      (let ((order (unwrap! (map-get? buy-orders {order-id: order-id}) (err ERR-NOT-FOUND))))
        (asserts! (is-eq (get buyer order) tx-sender) (err ERR-UNAUTHORIZED))
        (asserts! (get active order) (err ERR-INVALID-ORDER))
        (try! (as-contract (stx-transfer? (* (get amount order) (get max-price-per-token order)) CONTRACT-ADDRESS (get buyer order))))
        (map-set buy-orders {order-id: order-id} (merge order {active: false}))
        (ok true)
      )
    )
  )
)

(define-public (match-orders (sell-id uint) (buy-id uint) (trade-amount uint))
  (let
    (
      (sell-order (unwrap! (map-get? sell-orders {order-id: sell-id}) (err ERR-NOT-FOUND)))
      (buy-order (unwrap! (map-get? buy-orders {order-id: buy-id}) (err ERR-NOT-FOUND)))
      (match-id (+ (var-get order-nonce) u1))
      (price (get price-per-token sell-order))
      (total-cost (* trade-amount price))
      (fee (calculate-fee trade-amount price))
      (net-to-seller (- total-cost fee))
    )
    (asserts! (not (var-get contract-paused)) (err ERR-PAUSED))
    (asserts! (> sell-id u0) (err ERR-INVALID-ORDER))
    (asserts! (> buy-id u0) (err ERR-INVALID-ORDER))
    (asserts! (> trade-amount u0) (err ERR-INVALID-AMOUNT))
    (asserts! (and (get active sell-order) (get active buy-order)) (err ERR-INVALID-ORDER))
    (asserts! (<= block-height (get expiry-block sell-order)) (err ERR-ORDER-EXPIRED))
    (asserts! (<= block-height (get expiry-block buy-order)) (err ERR-ORDER-EXPIRED))
    (asserts! (<= trade-amount (get amount sell-order)) (err ERR-INVALID-AMOUNT))
    (asserts! (<= trade-amount (get amount buy-order)) (err ERR-INVALID-AMOUNT))
    (asserts! (<= price (get max-price-per-token buy-order)) (err ERR-INVALID-PRICE))
    (asserts! (or (get partial-fill-allowed sell-order) (is-eq trade-amount (get amount sell-order))) (err ERR-INVALID-PARAM))
    (asserts! (or (get partial-fill-allowed buy-order) (is-eq trade-amount (get amount buy-order))) (err ERR-INVALID-PARAM))
    ;; Transfer tokens (mock EnergyToken contract)
    (try! (as-contract (transfer-tokens (var-get admin) trade-amount (get seller sell-order) (get buyer buy-order))))
    ;; Transfer STX
    (try! (as-contract (stx-transfer? net-to-seller CONTRACT-ADDRESS (get seller sell-order))))
    (try! (as-contract (stx-transfer? fee CONTRACT-ADDRESS (var-get fee-recipient))))
    ;; Update orders
    (map-set sell-orders {order-id: sell-id} (merge sell-order {amount: (- (get amount sell-order) trade-amount)}))
    (map-set buy-orders {order-id: buy-id} (merge buy-order {amount: (- (get amount buy-order) trade-amount)}))
    (if (is-eq (get amount sell-order) trade-amount)
      (map-set sell-orders {order-id: sell-id} (merge sell-order {active: false}))
      true
    )
    (if (is-eq (get amount buy-order) trade-amount)
      (map-set buy-orders {order-id: buy-id} (merge buy-order {active: false}))
      true
    )
    ;; Record match
    (map-set matches {match-id: match-id}
      {
        sell-order-id: sell-id,
        buy-order-id: buy-id,
        amount-traded: trade-amount,
        price: price,
        timestamp: block-height,
        fee-collected: fee
      }
    )
    (var-set order-nonce match-id)
    (ok match-id)
  )
)

(define-public (initiate-escrow (amount uint) (recipient principal))
  (begin
    (asserts! (> amount u0) (err ERR-INVALID-AMOUNT))
    (asserts! (not (is-eq recipient CONTRACT-ADDRESS)) (err ERR-INVALID-RECIPIENT))
    (try! (escrow-stx (var-get admin) amount tx-sender recipient)) ;; Mock PaymentEscrow
    (ok true)
  )
)

;; Read-Only Functions
(define-read-only (get-sell-order (order-id uint))
  (map-get? sell-orders {order-id: order-id})
)

(define-read-only (get-buy-order (order-id uint))
  (map-get? buy-orders {order-id: order-id})
)

(define-read-only (get-match (match-id uint))
  (map-get? matches {match-id: match-id})
)

(define-read-only (get-fee-percent)
  (var-get fee-percent)
)

(define-read-only (is-paused)
  (var-get contract-paused)
)

(define-read-only (get-balance (account principal))
  ;; Replace with: (contract-call? 'SP...EnergyToken get-balance account)
  (ok u0) ;; Mock
)

(define-read-only (get-order-nonce)
  (var-get order-nonce)
)

;; Governance integration (mock)
(define-public (propose-fee-change (new-fee uint))
  ;; Replace with: (contract-call? 'SP...Governance propose-fee-change new-fee)
  (ok true)
)