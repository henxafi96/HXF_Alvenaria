# HXF Alvenaria

Software de paginação, dimensionamento e detalhamento de alvenaria estrutural (NBR 16868), com concreto armado
complementar (NBR 6118) e fundações (NBR 6122). Escopo atual: edificações de até 3 pavimentos.

> **Responsabilidade técnica.** O HXF Alvenaria é software livre, fornecido sem nenhuma garantia. Os resultados
> são apoio ao projeto: a conferência dos dados e dos resultados e a responsabilidade técnica pelo projeto são do
> usuário, profissional legalmente habilitado. O mesmo aviso sai no memorial de cálculo e na tela de entregáveis.

## Estrutura

| pasta | conteúdo |
|---|---|
| `packages/core/src` | `@hxf/core`: módulos já migrados para TypeScript estrito, sem dependência de interface. Destino de toda a lógica nova. |
| `packages/core/src/motor` | motor de cálculo (paginação, alvenaria, concreto, norma, fundações) em TypeScript estrito. |
| `packages/web` | `@hxf/web`: novo frontend em React + Vite (etapa 3), sobre o motor do core. Área de trabalho com etapas, vistas Planta · Fiadas · 3D, pendências e lançamento/edição na planta (ferramentas com atalho, encaixe, arrasto, desfazer). |
| `packages/formato` | `@hxf/formato`: especificação, tipos, esquema JSON e validador do arquivo `.hxfd` (troca de desenhos e propriedades com o HXF_OPD). |
| `packages/desktop` | `@hxf/desktop`: app para computador (Tauri 2) com a interface de `packages/web` numa janela própria, arquivos no disco e funcionamento sem internet. |
| `prototipo/src` | interface do protótipo (scripts clássicos). O build empacota o motor e a interface num único HTML. |
| `prototipo/test` | testes de caracterização (snapshots de projetos-exemplo) e invariantes físicas. |

## Comandos

```bash
npm ci
npm run typecheck        # tipos do core e dos testes
npm test                 # vitest: core + protótipo
npm run build:prototipo  # gera prototipo/dist/index.html
npm run fumaca           # abre o HTML no Chrome, carrega o exemplo e percorre as abas
npm run dev              # frontend novo em http://localhost:5173
npm run build:web        # gera packages/web/dist
npm run fumaca:web       # abre o frontend no Chrome e percorre planta, lançamento, fiadas, 3D e pendências
npm run check            # tudo acima
```

## App desktop (Tauri)

O programa é distribuído como aplicativo para computador. A interface é a de `packages/web`, que também roda no navegador em desenvolvimento: o cálculo
roda todo em TypeScript, e o lado nativo (Rust) só oferece as caixas de diálogo e o acesso aos arquivos.

- **No Windows:** os instaladores (.exe e .msi) saem da CI (workflow `Desktop`), como artefato de cada execução e,
  numa tag `v*`, num Release em rascunho.
- **Interface de fora, sem reinstalar (como no HXF_OPD):** se a pasta
  `Documentos\Projetos Software\HXF_Alvenaria\interface` (ou a de `HXF_ALVENARIA_INTERFACE`) tem uma interface
  compilada (`npm run build:web`, o conteúdo de `packages/web/dist`) com o marcador `hxf-interface.json` do mesmo lado
  nativo (`nativo`), o programa usa os arquivos dela em vez dos do instalador. Quando o build da pasta muda, aparece
  "Interface nova disponível — Recarregar". Como o cálculo roda na interface, quase toda mudança chega assim; só
  mudanças no lado nativo (Rust, plugins, permissões) pedem instalador novo, e então `NATIVO` sobe em `main.rs` e em
  `packages/web/vite.config.ts`. Apagar a pasta, ou `HXF_ALVENARIA_INTERFACE=embutida`, volta à interface do instalador.
- **Atualização automática do programa:** a cada versão nova no `main` (campo `version` do `tauri.conf.json`), o
  workflow `Desktop` publica o Release `v<versão>` com o instalador, a assinatura e o `latest.json`. O programa instalado
  consulta o `latest.json` ao abrir e a cada 30 min e oferece "Instalar e reiniciar"; o instalador baixado é conferido
  pela chave pública do `tauri.conf.json`. A chave privada fica no segredo `TAURI_SIGNING_PRIVATE_KEY` do repositório
  (sem senha); sem ele, a CI gera os instaladores sem os arquivos de atualização e não publica o Release.
- **Para compilar localmente:** é preciso o Rust (rustup) e, no Linux, as bibliotecas do WebKitGTK
  (`libwebkit2gtk-4.1-dev`, `libsoup-3.0-dev`, `librsvg2-dev`, `libayatana-appindicator3-dev`).

```bash
npm ci
npm run dev -w @hxf/desktop                # janela do app com recarga automática (usa o servidor do Vite)
cd packages/desktop && npx tauri build     # instalador para o sistema atual
npx tauri build --debug --no-bundle        # só o executável, para a fumaça
xvfb-run -a npm run fumaca -w @hxf/desktop # fumaça do desktop (Linux; precisa de tauri-driver e webkit2gtk-driver)
```

No app, **Abrir**, **Salvar** e **Salvar como** usam as caixas do sistema; há lista de recentes, "*" no título
quando há alteração não salva, confirmação ao fechar e cópia de segurança automática do projeto em edição na pasta de
dados do programa. O acesso a arquivos fica restrito aos tipos que o programa usa: projeto `.json` para ler e gravar;
`.hxfd`, DXF, `.xlsx` e `.docx` só para gravar.

## Entregáveis e o HXF_OPD

O programa não monta pranchas (decisão do dono, 22/11/2026). Em **Entregáveis** saem:

- **`.hxfd` (formato HXF Desenhos), para o HXF_OPD montar as pranchas.** Leva:
  - os desenhos na geometria neutra do HXF_CAD/OPD, cada traço com a função de plotagem e, nas barras, o tipo de
    armadura;
  - os pavimentos e as peças com as suas propriedades;
  - o quadro de ferros;
  - as tabelas prontas (resumo do aço, treliças, telas, concreto e forma, quantitativo de alvenaria, legenda dos
    blocos, pinos de dobramento);
  - as notas de projeto;
  - as pendências que tornam a emissão preliminar.

  A especificação está em [`packages/formato/FORMATO.md`](packages/formato/FORMATO.md), com o esquema JSON e um
  validador em `@hxf/formato`.
- **DXF dos desenhos (AutoCAD 2018):** os desenhos em escala real no espaço do modelo, uma fileira por família, sem
  folha.
- **Lista de materiais** (`.xlsx`) e **memorial de cálculo** (`.docx`).

## Unidades

Convenção única do core (`packages/core/src/unidades.ts`): dimensões em cm, vãos em m, forças em kN, momentos em kN·m,
tensões em MPa, áreas de aço em cm², diâmetros em mm. Conversões ficam dentro das funções.
O motor herdado usa internamente kN/cm² e kN·cm no concreto; os testes de equivalência fazem a ponte.

## Motor de cálculo

O motor em `packages/core/src/motor` (paginação, descida de cargas e alvenaria, concreto, norma, fundações) veio do
protótipo e foi convertido para TypeScript estrito com resultado idêntico ao da versão 0.11.0, conferido contra a
cópia congelada em `packages/core/test/legado`. Ele mantém as unidades internas do protótipo; as funções de
referência em MPa/kN·m ficam em `packages/core/src` fora dessa pasta.

## Testes

- **Valores de referência**: exemplos calculados à mão e tabelas do manual Parsekian & Medeiros (Tabela 3.2 e 20.1).
- **Equivalência**: o motor e as funções do core são comparados com a cópia congelada do protótipo 0.11.0 (`packages/core/test/legado`), campo a campo.
- **Caracterização**: `prototipo/test/__snapshots__` guarda o resultado completo dos projetos-exemplo. Mudança de
  snapshot é mudança de resultado de cálculo: revisar e justificar no PR (`npx vitest run -u` para aceitar).

## Referências técnicas

**Normas ABNT** (o memorial de cálculo lista as edições usadas no projeto):

| Assunto | Normas |
|---|---|
| Alvenaria estrutural | NBR 16868-1:2020 (projeto), NBR 16868-2:2020 (execução e controle), NBR 16868-3 (ensaios) |
| Componentes | NBR 6136 (blocos de concreto), NBR 15270-1 (blocos cerâmicos), NBR 8491 (tijolo de solo-cimento, sem função estrutural) |
| Concreto armado | NBR 6118:2023, NBR 12655, NBR 7480 (barras), NBR 7481 (telas soldadas), NBR 7191 (desenho de armaduras) |
| Ações e segurança | NBR 6120:2019 (cargas), NBR 6123 (vento), NBR 8681:2003 (combinações) |
| Fundações | NBR 6122:2019, NBR 8036 (sondagens) |

**Bibliografia**

- PARSEKIAN, G. A.; MEDEIROS, W. A. *Parâmetros de projeto de alvenaria estrutural com blocos de concreto*. 2. ed.
  Tabela 3.2 (resistências de bloco, argamassa, graute e prisma, incorporada à NBR 16868-1) e Tabela 20.1 (capacidade
  das paredes), reproduzidas pelo motor; modulação (cap. 2).
- BASTOS, P. S. S. *Alvenaria estrutural*. Notas de aula da disciplina 2156. Bauru: UNESP, Departamento de Engenharia
  Civil, jul. 2021. Disponível em <https://wwwp.feb.unesp.br/pbastos/pag_alv.estrutural.htm>. Dimensionamento pela
  NBR 16868:2020 (compressão, forças concentradas, flexão, cisalhamento, flexocompressão), distribuição de cargas
  verticais e interação de paredes, vento, desaprumo, abas e contraventamento.
- NONATO, L. F. C. *Alvenaria estrutural descomplicada: guia prático*. 2013. Coordenação modular, subsistemas
  (instalações, esquadrias, revestimentos), técnicas de execução (marcação e elevação) e patologias. Anterior à
  NBR 16868.

**Métodos de cálculo:** coeficientes de Grashof/Marcus (lajes armadas em cruz), método de Blévot (blocos sobre 3 e 4
estacas), grelha sobre base elástica de Winkler (radier), fatores de forma de Perloff/Schleicher (recalque de sapata),
Décourt-Quaresma (capacidade de estaca, só no gerador automático com SPT).

## Licença

Copyright (C) 2026 HXF.

Este programa é software livre: você pode redistribuí-lo e modificá-lo nos termos da GNU General Public License,
versão 3 ou (a seu critério) qualquer versão posterior, publicada pela Free Software Foundation. Ele é distribuído
na esperança de ser útil, mas SEM NENHUMA GARANTIA, nem mesmo a garantia implícita de COMERCIABILIDADE ou de
ADEQUAÇÃO A UM FIM ESPECÍFICO. Veja o texto completo em [`LICENSE`](LICENSE).
