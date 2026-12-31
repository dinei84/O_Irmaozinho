/**
 * Port de pagamento (D-11: port global).
 *
 * A implementacao concreta (Mercado Pago) e portada de `functions/gateways/`
 * para `adapters/payment/` na Fase 4 — ela sobrevive quase intacta, por ja ser
 * um port/adapter na pratica.
 *
 * Declarado aqui, sem metodos, porque a Fase 1 nao define o contrato de
 * pagamento: faze-lo agora, sem o caso de uso na mao, produziria uma interface
 * adivinhada. O arquivo existe para que a Fase 4 saiba onde escrever.
 */

export type PaymentGateway = never;
