# Formato HXF Desenhos (`.hxfd`) — versão 1

Arquivo de troca entre os programas HXF. Um programa de projeto (HXF Alvenaria, e no futuro outros) exporta os
desenhos **já classificados** e as **propriedades das peças**; o HXF_OPD (Organizador de Pranchas e Desenhos) abre o
arquivo e monta as pranchas **sem reconhecer nada de novo**, como faria com um DXF.

- Decisão do dono, 22/11/2026: o HXF Alvenaria deixa de montar pranchas. Elas passam a ser feitas no HXF_OPD, para
  todos os tipos de projeto.
- Esta especificação é a referência. `src/tipos.ts` traz os mesmos tipos em TypeScript, `esquema/hxfd-1.schema.json`
  traz o JSON Schema (draft 2020-12) e `src/validar.ts` traz um validador sem dependências.

## 1. Arquivo

| Item | Valor |
|---|---|
| Extensão | `.hxfd` |
| Conteúdo | JSON (RFC 8259) em UTF-8, sem BOM |
| Tipo MIME | `application/vnd.hxf.desenhos+json` |
| Identificação | `"formato": "HXF-DESENHOS"` e `"versao": 1` no objeto raiz |

**Regras para quem lê:**
- Recusar o arquivo se `formato` for diferente de `"HXF-DESENHOS"`.
- Recusar se `versao` for maior que a versão que o leitor conhece. Nesse caso, avisar o usuário: "arquivo de versão mais nova".
- **Ignorar campos desconhecidos.** Versões novas podem acrescentar campos sem mudar `versao`. Só uma mudança incompatível aumenta `versao`.
- Campos com prefixo `x-` são extensões de um programa e podem ser ignorados por todos os outros.

## 2. Unidades e coordenadas

| Grandeza | Unidade |
|---|---|
| Coordenadas e medidas dos desenhos | **cm de obra** (escala real), x para a direita, **y para cima** |
| Ângulos | graus, sentido anti-horário |
| Diâmetro de barra | mm |
| Comprimento de barra | cm |
| Comprimento total de aço | m |
| Massa | kg |
| Área | m² |
| Volume | m³ |
| Espessura de traço (`w`) e tracejado (`dash`) | **mm de papel** |
| Altura de texto (`h`) | **cm de desenho**: o corpo da fonte (em), como no HXF_CAD e no HXF_OPD |

**Escala e textos:**
- Cada desenho tem uma **escala recomendada** (`escala`, 1:n). Os textos foram dimensionados para ela: no papel, um texto mede `h × 10 / escala` mm. Por exemplo, h = 10 a 1:50 dá 2 mm.
- Se o leitor mudar a escala do desenho, ele pode manter os textos com o tamanho de papel da escala recomendada. É o que o OPD já faz com o `refScale` dos detalhes do Eberick.
- No OPD, cada detalhe importado tem `unitMm = 10` (1 unidade = 1 cm de obra) e `refScale = escala`.

Cada desenho tem a sua própria origem. Os `limites` dizem onde ele está. O leitor pode transladar o desenho à vontade.

## 3. Objeto raiz

```jsonc
{
  "formato": "HXF-DESENHOS",
  "versao": 1,
  "gerador": {"programa": "HXF Alvenaria", "versao": "0.1.0", "calculo": "0.20.0", "disciplina": "alvenaria-estrutural"},
  "criado": "2026-11-22T18:00:00.000Z",
  "projeto": {"nome": "Casa térrea", "cliente": "", "endereco": "", "revisao": "0", "data": "22/11/2026",
              "empresa": "", "responsavel": "", "registro": ""},
  "situacao": {"preliminar": false, "pendencias": []},
  "pavimentos": [ /* §4 */ ],
  "desenhos": [ /* §5 */ ],
  "elementos": [ /* §7 */ ],
  "barras": [ /* §8 */ ],
  "tabelas": [ /* §9 */ ],
  "notas": ["1. Dimensões em centímetros…"]
}
```

| Campo | Obrigatório | Descrição |
|---|---|---|
| `formato`, `versao` | sim | identificação (§1) |
| `gerador` | sim | `programa` e `versao` do programa que gravou. Opcionais: `calculo` (versão das rotinas de cálculo) e `disciplina` (`alvenaria-estrutural`, `concreto-armado`, `fundacoes`, …) |
| `criado` | sim | data e hora da gravação (ISO 8601) |
| `projeto` | sim | dados do carimbo, todos texto e opcionais: `nome`, `cliente`, `endereco`, `revisao`, `data`, `empresa`, `responsavel`, `registro`, `contato` |
| `situacao` | sim | `preliminar: true` quando o programa de origem tem pendências que impedem a emissão final, e `pendencias` com o texto de cada uma. O OPD deve marcar as pranchas como PRELIMINAR |
| `pavimentos` | sim | pode ser vazio |
| `desenhos` | sim | pode ser vazio |
| `elementos`, `barras`, `tabelas`, `notas` | não | ausentes equivalem a listas vazias |

## 4. Pavimentos

```json
{"id": "F1", "nome": "Térreo", "ordem": 0, "repeticoes": 1, "cota": 0}
```

- `id`: texto, único no arquivo. É a referência usada por desenhos, elementos e tabelas.
- `ordem`: inteiro, de baixo para cima. A fundação, quando é um nível próprio, tem ordem menor que a do térreo.
- `repeticoes`: quantas vezes o pavimento se repete (pavimento tipo). O padrão é 1.
- `cota`: opcional, nível da base do pavimento em cm.

## 5. Desenhos

```jsonc
{
  "id": "modulacao|F1|P1",
  "titulo": "Modulação da parede P1",
  "familia": "Paredes",
  "tipo": "elevacao",
  "pavimento": "F1",
  "grupo": null,
  "escala": 25,
  "limites": {"x0": -40, "y0": -60, "x1": 640, "y1": 320},
  "elementos": ["par|F1|P1"],
  "entidades": [ /* §6 */ ]
}
```

| Campo | Obrigatório | Descrição |
|---|---|---|
| `id` | sim | único e **estável** entre exportações do mesmo projeto. Ao abrir de novo um arquivo do mesmo projeto, o leitor deve manter a prancha, a posição e a escala de cada desenho de mesmo `id`, como o OPD faz ao reimportar um DXF de mesmo nome |
| `titulo` | sim | título da vista |
| `familia` | sim | agrupa os desenhos em pranchas. Lista recomendada, nesta ordem: `Paredes`, `Fundação`, `Formas`, `Lajes`, `Escadas`, `Vigas`, `Pilares`, `Detalhes`, `Vistas 3D`. Outras são aceitas |
| `tipo` | sim | `planta`, `elevacao`, `corte`, `secao`, `detalhe`, `perspectiva` ou `tabela` |
| `pavimento` | sim | `id` do pavimento, ou `null` para um desenho da obra toda (fundação, vistas 3D) |
| `grupo` | não | desenhos com o mesmo `grupo` vão na mesma viewport, cada um com o seu nome acima. É o caso das vigas, das seções das vigas e das seções da canaleta de um pavimento. `null` ou ausente: uma viewport por desenho |
| `escala` | sim | escala recomendada (o `n` de 1:n). Nas perspectivas (`tipo: "perspectiva"`), ela só dimensiona o desenho na folha e o título leva "SEM ESCALA". `null` vale para um desenho sem tamanho definido, que o leitor ajusta à viewport |
| `limites` | sim | retângulo que envolve todas as entidades, em cm |
| `elementos` | não | `id` dos elementos (§7) mostrados no desenho. É a ligação com as propriedades e com o aço (§8) |
| `entidades` | sim | a geometria (§6) |

A ordem da lista `desenhos` é a ordem de emissão sugerida.

## 6. Entidades

A geometria usa **as mesmas chaves das entidades neutras do HXF_CAD e do HXF_OPD** (`DrawingRecorder`), para o
leitor copiar sem conversão. A essas chaves se somam as chaves de significado (`funcao`, `kind`, `camada`, `elemento`).

### 6.1 Geometria

| `k` | Campos | Descrição |
|---|---|---|
| `pl` | `pts: [[x,y],…]`, `closed?: boolean` | linha ou polilinha. Com `closed`, fecha no primeiro ponto |
| `fill` | `pts: [[x,y],…]`, `rings?: [[[x,y],…],…]`, `alpha?: number` | área cheia. `rings` são furos (par-ímpar) |
| `circle` | `c: [x,y]`, `r`, `fill?: boolean` | círculo: contorno ou, com `fill`, cheio |
| `text` | `p: [x,y]`, `s`, `h`, `align?`, `rot?`, `bold?`, `font?` | texto. `p` é o ponto de inserção na linha de base. `align`: `left` (padrão), `center` ou `right`. `rot` em graus. `font: "title"` indica a fonte de títulos (Chakra Petch no OPD). Uma linha por entidade |

Campos comuns de apresentação, todos opcionais:
- `color`: `#rrggbb`, a cor do programa de origem (por exemplo o preenchimento de cada tipo de bloco);
- `w`: espessura em mm de papel;
- `dash`: tracejado em mm de papel, `[traço, espaço]`, ou `null`.

Na plotagem, a pena e a cor de cada traço vêm da `funcao` (§6.2), e não de `color`. Só os preenchimentos (`fill`)
e os traços sem `funcao` usam `color`.

### 6.2 Significado

| Campo | Valores | Descrição |
|---|---|---|
| `funcao` | ver a tabela abaixo | função do traço na plotagem. Obrigatório em `pl`, `circle` e `text` |
| `kind` | `pos`, `neg`, `est`, `long`, `dist`, `trel` | tipo de armadura, com as mesmas chaves de `REBAR_KINDS` do OPD. Obrigatório quando `funcao` é `armadura` |
| `camada` | texto | camada do programa de origem (no HXF Alvenaria: `bloco`, `especial`, `canaleta`, `graute`, `armadura`, `vao`, `concreto`, `fundacao`, `estaca`, `referencia`, `cota`, `eixo`, `texto`). Serve para filtros e para o DXF do OPD |
| `elemento` | `id` de elemento | a peça a que o traço pertence, quando o programa de origem sabe |

`funcao` e a plotagem padrão do OPD (`PlotStyle`):

| `funcao` | O que é | Plotagem padrão |
|---|---|---|
| `corte` | contorno cortado (alvenaria e concreto em planta de fiada e em seções) | preto 0,35 |
| `vista` | contorno em vista (elevações, formas, peças vistas) | preto 0,25 |
| `oculto` | peças abaixo ou escondidas | preto 0,13 tracejado |
| `armadura` | barras; a cor e a pena vêm do `kind` | cor do tipo: 0,35 (`pos`, `neg`, `long`) ou 0,25 (`est`, `dist`, `trel`) |
| `cota` | cotas, chamadas e linhas de referência | preto 0,13 |
| `eixo` | eixos e linhas de construção | cinza 0,09 |
| `auxiliar` | grades, marcas e traços auxiliares | cinza 0,09 |
| `hachura` | preenchimentos e hachuras (em `fill`, opcional) | `color` ou cinza 0,09 |
| `texto` | textos | preto |

Os textos de chamada de armadura levam `funcao: "texto"`. Podem levar também `kind`, para quem quiser colori-los.

## 7. Elementos

As peças do projeto com as suas propriedades, para o leitor mostrar ao clicar num desenho, montar tabelas ou conferir.

```json
{
  "id": "vig|F1|V101",
  "tipo": "viga",
  "nome": "V101",
  "pavimento": "F1",
  "propriedades": [
    {"chave": "b", "rotulo": "Largura", "valor": 14, "unidade": "cm"},
    {"chave": "h", "rotulo": "Altura", "valor": 39, "unidade": "cm"},
    {"chave": "inf", "rotulo": "Armadura inferior", "valor": "2Ø10"}
  ]
}
```

- `id`: único no arquivo e estável entre exportações.
- `tipo`: vocabulário aberto. Os tipos de hoje são `parede`, `viga`, `laje`, `escada`, `patamar`, `pilar`, `radier`, `bloco`, `sapata`, `baldrame` e `estaca`.
- `pavimento`: `id` do pavimento ou `null`.
- `propriedades`: lista ordenada para exibição.
  - `chave`: identificador estável, para programas.
  - `rotulo`: texto para pessoas.
  - `valor`: número, texto ou booleano.
  - `unidade`: opcional, texto livre (`cm`, `MPa`, `kN/m`).

## 8. Barras (quadro de ferros)

Uma linha do quadro de ferros por posição. O OPD pode montar com elas a tabela de aço de cada viewport: são as
barras dos elementos dos desenhos daquela viewport.

```json
{"elemento": "vig|F1|V101", "nomeElemento": "V101", "posicao": "N1", "aco": "CA-50", "diametro": 10,
 "quantidade": 2, "comprimento": 412, "total": 8.24, "obs": "inferior"}
```

| Campo | Descrição |
|---|---|
| `elemento` | `id` do elemento, ou `null` quando a barra não pertence a um elemento do arquivo |
| `nomeElemento` | texto da coluna "Elemento" do quadro, como o programa de origem escreve |
| `posicao` | `N1`, `N2`… (texto) |
| `aco` | `CA-50` ou `CA-60` |
| `diametro` | mm |
| `quantidade` | inteiro |
| `comprimento` | comprimento de cada barra, em cm, já arredondado como no quadro |
| `total` | comprimento total, em m (`quantidade × comprimento / 100`) |
| `obs` | opcional |

As barras são **sem perdas** e já incluem as repetições do pavimento tipo, como no quadro do programa de origem.

## 9. Tabelas

Tabelas prontas que o programa de origem já monta: resumo do aço, treliças, telas, concreto e forma, quantitativo
de blocos, legenda dos blocos, pinos de dobramento e outras.

```json
{
  "id": "resumo-aco",
  "titulo": "Resumo do aço (+10% de perdas, barras de 12 m)",
  "pavimento": null,
  "colunas": [{"titulo": "Aço", "tipo": "texto"}, {"titulo": "Ø", "unidade": "mm", "tipo": "numero", "casas": 1},
              {"titulo": "Peso", "unidade": "kg", "tipo": "numero", "casas": 1}],
  "linhas": [["CA-50", 10, 31.4]],
  "total": ["Total", null, 31.4]
}
```

- `colunas[].tipo`:
  - `texto`;
  - `numero`: o valor é um número JSON, e `casas` diz quantas casas decimais mostrar;
  - `cor`: o valor é `#rrggbb` e o leitor mostra uma amostra da cor.
- `linhas`: uma lista por linha, com um valor por coluna. `null` é célula vazia.
- `total`: opcional, linha de total destacada.
- `pavimento`: opcional. `null` quer dizer obra toda.
- Os números vão como número JSON. O leitor formata com vírgula decimal.

## 10. Notas

`notas` é uma lista de parágrafos com as notas de projeto (materiais, cobrimentos, execução), na ordem em que
devem sair na prancha.

## 11. Leitura no HXF_OPD (recomendação)

1. Ler o arquivo e validar (`validarHxfd`).
2. Cada desenho vira um detalhe do usuário (`SheetSet.addUserDetail`), com estes campos:
   - `kind: 'hxfd'`, `source: 'hxfd'`, `fileName` (o nome do arquivo);
   - `name` = `titulo`, `family` = `familia`, `storey` = o nome do pavimento, `storeyRank` = `ordem`;
   - `scale` = `escala`, `unitMm: 10`, `refScale` = `escala`;
   - `entities`: as entidades, transladadas para a origem (`toOrigin`) e com `kind` mantido. A `funcao` dá a classe de plotagem: `corte` → CUT, `vista` → VIEW, `oculto` → HIDDEN, `cota` → DIM, `eixo` e `auxiliar` → AUX, `hachura` → HATCH, `texto` → TEXT.
3. `grupo` → mesma viewport (`gid`).
4. Na reimportação, casar pelo `id` do desenho, para manter as posições.
5. `barras` → tabela de aço por viewport e relação do aço; `tabelas` → tabelas na coluna ou em folha própria; `notas` → notas da prancha; `projeto` → campos do selo; `situacao.preliminar` → marca PRELIMINAR.

## 12. Histórico

| Versão | Data | Mudança |
|---|---|---|
| 1 | 22/11/2026 | primeira versão |
