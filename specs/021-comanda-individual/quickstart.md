# Roteiro de conferência: 021 — Comanda individual

Banco local (`pnpm db:up`, `pnpm db:migrate`), seed do e2e e `next dev --experimental-https` (a
câmera exige HTTPS).

1. Gerente: **Pedidos → Comandas**, criar de 1 a 50 ("50 comandas criadas"); de 45 a 60 ("10 comandas
   criadas · Já existiam: 45 a 50"). Imprimir a folha.
2. Com uma conta de mesa aberta, tentar trocar para **Comanda**: "Feche todas as contas antes de
   trocar o modo." Fechar a conta e trocar. Auditoria mostra a troca.
3. Ler o QR code impresso da Mesa 12: "Use o QR code da sua comanda para pedir."
4. Garçom: Mesa 12 → X-Burger → Enviar → ler a Comanda 45 → "Mesa 12 · Comanda 045" → Confirmar.
   Cozinha mostra "Mesa 12 · Comanda 045". Lançar pedido mostra "1 comanda · R$ 34,00".
5. Tablet da Mesa 12: Suco → Enviar → mostrar a Comanda 46 → "Enviar para a Comanda 046?" →
   Confirmar. Cozinha: "Mesa 12 · tablet · Comanda 046". Sem mostrar nada por 60 s: volta ao
   carrinho com o Suco.
6. Celular: ler a Comanda 47 → cardápio "Comanda 047" → pedir. Cozinha: "Comanda 047 · celular".
7. Garçom: Mesa 12 → digitar 48 → pedir. Agora "3 comandas" na Mesa 12 (a 47 não tem mesa).
8. Cozinha entrega tudo. Caixa: ler a Comanda 45 no leitor USB → conta só com o X-Burger → Pix →
   Fechar. Comanda 45 volta a **Livre**. Ler a 46 pela câmera → Dinheiro com troco → Fechar. Ler a
   47 → o celular da 47 vê "Esta comanda foi fechada." depois do fechamento.
9. Ler uma comanda livre: "Comanda 050 sem consumo." Ler um cartão de outro restaurante: "Comanda
   inválida."
10. Fechar caixa: o turno soma os pagamentos das comandas fechadas; Contas fechadas filtra pela 45.
11. Voltar para **Conta por mesa** (sem contas abertas) e conferir que a mesa pede como antes.
