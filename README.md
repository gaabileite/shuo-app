# shuō (说) — flashcards de mandarim

Aplicativo para memorizar caracteres chineses, seu **pīnyīn** e **significados em português**.
O app já vem com ~400 caracteres (vocabulário de nível HSK 1–2, agrupados por tema), mas a revisão usa
**somente os que você marcou como já estudados em aula**.

## Como funciona

1. Em **Meus caracteres**, marque o que você já viu em aula (um a um, ou por categoria com "Marcar todos").
2. Em **Revisar**, escolha **o que treinar** (caractere, pīnyīn e significado) e comece. Por padrão, um caractere aparece num cartão e, abaixo dele, você digita o **pīnyīn** e o **significado**.
3. Aperte **Enter**: o cartão vira e mostra a resposta correta, com a correção da sua resposta.
   Aperte **Enter** de novo para o próximo cartão.

O que treinar (interruptores na tela inicial): os itens ligados são os que **você responde**; o que ficar
desligado aparece como dica no cartão. Ligue 1 ou 2 itens, sempre sobrando um para servir de dica:

| Você responde | O cartão mostra |
|---|---|
| pīnyīn + significado (padrão) | caractere |
| pīnyīn | caractere + significado |
| significado | caractere + pīnyīn |
| caractere (digite o hanzi) | pīnyīn + significado |
| caractere + pīnyīn | significado |
| caractere + significado | pīnyīn |

A dica nunca revela o que você está treinando: o servidor só envia os campos que não são respondidos. O acerto
exige todos os itens treinados certos, e o progresso da repetição espaçada é único por caractere, qualquer que
seja o modo. Para o caractere, a correção é exata (ignora só espaços).

Detalhes da correção:

- **Pīnyīn**: aceita acentos (`nǐ`) ou números (`ni3`); `v`/`u:` valem como `ü`; tom neutro pode ficar sem número.
  Sílaba certa com tom errado é sinalizada como "quase" e, por padrão, conta como erro (tom importa em mandarim).
  O interruptor **Diferenciar tons** da tela inicial desliga essa exigência: com ele desligado, basta a sílaba
  (`ni`, `ni2` ou `ni3` valem para 你); o aviso de tom errado continua aparecendo. A escolha fica salva no navegador.
  Caracteres com mais de uma leitura (ex.: 好 `hǎo/hào`) aceitam qualquer uma.
- **Significado**: ignora acentos, maiúsculas e artigos; aceita qualquer um dos significados cadastrados
  (ex.: "cão" ou "cachorro" para 狗) e tolera um erro de digitação.
- Discorda da correção? Use **"Na verdade, acertei/errei"** no cartão virado.
- Cartas erradas voltam ao fim da mesma sessão.
- A revisão usa repetição espaçada (caixas de Leitner: 1, 3, 7, 14 e 30 dias). Acertar sobe de caixa; errar volta ao início.

## Rodando

Requer **Node.js 22.13+** (usa o SQLite embutido, `node:sqlite`). Não há dependências para instalar.

```bash
npm start        # http://localhost:3000
npm test
```

Variáveis de ambiente: `PORT` (padrão `3000`) e `DB_PATH` (padrão `data/shuo.db`, criado na primeira execução).

## Estrutura

```
data/characters.psv   base de caracteres (hanzi|pinyin|significados|categoria)
src/server.js         servidor HTTP, rotas da API e arquivos estáticos
src/service.js        regras: biblioteca, fila de revisão, respostas, estatísticas
src/checker.js        correção de pīnyīn e significado
src/srs.js            agendamento da repetição espaçada
src/db.js             schema SQLite e carga dos caracteres
public/               frontend (HTML/CSS/JS puro, sem build)
public/logo.svg       símbolo do shuō (balão de fala), vetorizado a partir da arte original; também é o favicon
public/ds/            design system shuō (tokens.css, components.css) — não edite à mão
test/                 testes (node:test)
```

A cada inicialização o servidor sincroniza `data/characters.psv` com o banco **sem apagar seu progresso**.
Para adicionar ou corrigir caracteres, edite o arquivo e reinicie (o `npm test` valida o formato).

## API

| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/characters?category=&learned=1\|0&q=` | Lista caracteres (com `learned`) |
| GET | `/api/categories` | Categorias com total e quantos já estudados |
| PUT | `/api/characters/:id/learned` | `{ "learned": true }` |
| POST | `/api/characters/learned` | Em lote: `{ "ids": [..] }`, `{ "category": "..." }` ou `{ "all": true }`, mais `"learned"` |
| GET | `/api/review/queue?limit=&category=&all=1&train=` | Cartas a revisar; `train` (ex.: `pinyin,meaning`) lista o que será respondido e o `prompt` de cada carta traz só o resto |
| POST | `/api/review/:id/answer` | `{ "pinyin", "meaning", "hanzi", "train", "strictTones" }` → correção dos itens treinados + resposta certa |
| POST | `/api/review/:id/override` | `{ "correct": true\|false }` corrige a nota da última resposta |
| GET | `/api/stats` | Estudados, a revisar, dominados, acertos de hoje |

## Design

O frontend segue o design system shuō: tokens de cor, tipografia, espaço e raio em `public/ds/tokens.css`,
componentes `sh-*` em `public/ds/components.css` (reimplementados em JS puro em `public/app.js`) e as regras de
conteúdo em `public/ds/README.md`. O tema claro/escuro segue o sistema. As fontes vêm do Google Fonts (com
fallback para as fontes do sistema se estiver offline). O cartão vira com uma animação 3D de 0,6 s, uma exceção
consciente à regra de "sem movimento decorativo" do design system; ela é desativada quando o sistema
operacional pede para reduzir movimento.

O app é de usuário único (sem login): o progresso fica no banco local.
