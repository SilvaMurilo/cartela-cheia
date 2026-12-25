# Cartela Cheia

Bingo virtual para jogar em família, cada um no seu celular. Uma pessoa organiza em `/admin`; as outras compram cartelas e acompanham em `/jogar`. O saldo é fictício: não há pagamento real.

React Router 7 (SSR), TypeScript, Tailwind 4 e Postgres (Neon), pronto para a Vercel.

## Publicar na Vercel

1. Em [vercel.com/new](https://vercel.com/new), importe este repositório. Não mude as opções de build.
2. Em **Environment Variables**, crie:

   | Nome | Valor |
   | --- | --- |
   | `ADMIN_USER` | usuário do organizador |
   | `ADMIN_PASSWORD` | senha do organizador (não pode ser `123`) |
   | `SESSION_SECRET` | texto aleatório longo, por exemplo o resultado de `openssl rand -hex 32` |

3. Clique em **Deploy**. O site ainda não abre, porque falta o banco.
4. No projeto, abra **Storage**, escolha **Neon** no Marketplace, selecione a região **São Paulo** e conecte ao projeto. Isso cria a variável `DATABASE_URL`.
5. Em **Deployments**, abra o último deploy e escolha **Redeploy**. As tabelas são criadas durante o build.
6. Abra `/admin`, entre e cadastre os jogadores. Mande para a família o endereço do site.

Para criar as tabelas à mão, cole o conteúdo de [`db/schema.sql`](db/schema.sql) no SQL Editor do Neon. O script pode rodar várias vezes sem perder dados.

## Rodar no computador

Precisa de Node 22.18 ou mais novo e de um Postgres.

```bash
npm install
cp .env.example .env   # preencha os valores
npm run db:setup       # cria as tabelas
npm run dev
```

O `npm run dev` também mostra um endereço de rede, para abrir no celular pelo mesmo Wi-Fi.

## Como se joga

1. O organizador cadastra cada jogador com nome e saldo inicial. A senha de todos é `123`.
2. Antes do primeiro número, o organizador escolhe quantas linhas e cheias valem na rodada. Os jogadores compram cartelas e podem vendê-las de volta pelo preço pago. Compra e venda fecham no primeiro número.
3. O organizador toca em **Sortear**. Cada pessoa toca nos números da própria cartela; número que ainda não saiu é recusado.
4. Vale **linha** (horizontal ou vertical) e **cheia** (cartela completa). Quem completar precisa marcar e tocar em **Avisar**.
5. O aviso não para o jogo. O organizador toca em **Pausar e conferir**, vê a cartela e marca quem ganhou, com ou sem prêmio, ou recusa. Se alguém avisar só de boca, dá para conferir em **Jogadores → Cartelas**.
6. **Fim da rodada** limpa cartelas e números; saldos e histórico ficam.

O organizador também pode:

- jogar, em **Jogar também**, com cartelas que marcam sozinhas; o saldo dele fica no topo do painel, e um toque ali ajusta o valor;
- escolher em **Jogadores** quem mais marca sozinho (o padrão é marcar à mão);
- adicionar, remover ou definir o saldo de uma pessoa ou de todas de uma vez;
- ver em **Histórico → Relatório** quanto cada um gastou, ganhou e o resultado, no total ou por rodada;
- tocar em **Balançar** para fazer o som das bolas de bingo, que sai só no aparelho dele ([gravação de SMKoski02](https://freesound.org/s/878755/), CC0).

## Backup

Em **Ajustes**, "Baixar backup" gera o `db.json` com todos os dados. "Restaurar backup" confere o arquivo (inclusive se os saldos batem com as movimentações), pede confirmação e troca tudo de uma vez. O arquivo contém nomes e saldos da família: guarde em lugar privado.

A Vercel limita cada envio a 4,5 MB, o que dá milhares de cartelas. Acima disso, use o backup do próprio Neon.

## Bom saber

- As telas abertas consultam o servidor a cada 2 segundos e param quando o celular bloqueia ou troca de aba. Feche o jogo ao terminar para o banco do Neon poder dormir.
- Como a senha dos jogadores é sempre `123`, quem souber o nome de alguém entra na conta dessa pessoa.
- Trocar `ADMIN_PASSWORD` encerra as sessões abertas do organizador.

## Testes

```bash
npm run typecheck
npm test
```

Os testes de banco só rodam com `TEST_DATABASE_URL`. **Esse banco é apagado**, então use um só para isso.

## Onde fica cada coisa

| Caminho | Conteúdo |
| --- | --- |
| `app/lib/bingo.ts` | regras da cartela, linha e bingo |
| `app/server/` | banco, sessão, jogo, histórico e backup (nunca vai para o navegador) |
| `app/routes/` | telas e API |
| `db/schema.sql` | tabelas |
