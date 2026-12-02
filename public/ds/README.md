## Fundamentos de conteúdo

O shuō (说, "falar") ensina mandarim por prática oral. A voz é encorajadora, direta e calma: fale com a pessoa por "você", use frases curtas e verbos no imperativo ("Pratique", "Repita", "Revise"). Escreva o nome do produto sempre como **shuō**, em minúsculas e com o macron, em qualquer tela. Não use emojis nem pontos de exclamação em sequência; comemore com palavras ("Boa sequência: 12 dias").

Mostre sempre hanzi, pinyin com marcas de tom e significado em português, nessa ordem. Nunca escreva pinyin sem as marcas (`nǐ hǎo`, não `ni hao`). Exemplos reais de texto: "Praticar agora", "Palavras aprendidas", "Erros de tom", "Revise 8 palavras hoje".

## Fundamentos visuais

**Cor.** Use `canvas` como fundo de página e `surface` para cartões. Texto principal em `ink`; texto secundário, rótulos e pinyin em `ink-muted`. `lilac` é a cor da marca; `sage` e `moss` apoiam. `gold`, `leaf` e `ember` são cores de estado e de progresso: `leaf` para sucesso, `gold` para alerta, `ember` para erro. Qualquer texto sobre `lilac`, `sage`, `gold`, `leaf` ou `ember` usa `on-accent`; sobre `moss`, `on-moss`. Status nunca depende só da cor: acompanhe com palavra ou ícone (veja `Badge`). O tema escuro (`dark`) troca só os tokens semânticos; as cores de marca permanecem.

**Tipografia.** Títulos e números em `display-xl`, `display-lg`, `heading`, `numeral-lg` e `numeral` (Bricolage Grotesque). Texto de interface em `title`, `body`, `body-sm`, `caption` e `label` (DM Sans). Hanzi em `hanzi-display`, `hanzi-lg` e `hanzi` (Noto Serif SC); em tabelas e botões, `hanzi-ui` (Noto Sans SC). Pinyin em `pinyin` (Noto Sans), que traz os caracteres com marcas de tom. Marque o idioma com `lang="zh-Hans"` em todo trecho com hanzi.

**Espaço e forma.** Padding de cartões em `space-5`; distância entre cartões em `space-5`; entre seções em `space-6`. Cartões usam `radius-lg`, painéis grandes `radius-xl`, e botões, abas, badges e barras `radius-pill`. Elevação só com `shadow-card` no tema claro; no escuro, separe com `line`.

**Bordas e foco.** Contornos decorativos usam `line`; qualquer controle interativo usa `line-strong` (3:1 ou mais). O anel de foco é sólido, de 2px, na cor `focus-ring`, com 2px de afastamento, legível em ambos os temas.

**Os cinco tons.** `tone-1` a `tone-4` colorem os chips de tom (plano, ascendente, descendente-ascendente, descendente); o neutro usa `surface-sunken` com borda `line-strong`. Essas cores pertencem só aos tons: não as reutilize para outros significados, e sempre mostre a marca e o número do tom no chip.

**Movimento.** Transições curtas (150 ms) só em cor de fundo e de borda. Sem animações decorativas.

## Iconografia

Este sistema não traz biblioteca de ícones nem logotipo. O nome **shuō** é composto em `display-xl`, sem marca gráfica desenhada. Para ícones de interface, use um conjunto de traço de 1,5px com cantos arredondados, na cor do texto ao redor, sempre acompanhado de rótulo. Os glifos de `Badge` (✓ ! × i) são caracteres de texto, não ícones. Sem emojis.
