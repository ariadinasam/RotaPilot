# RotaPilot

Aplicação web responsiva para organizar encomendas, planejar a ordem das paradas, registrar tentativas de entrega e acompanhar valores do turno.

## Como executar

Este projeto faz parte do workspace pnpm na raiz do repositório.

```sh
pnpm install
pnpm --filter @workspace/db run push
pnpm --filter @workspace/api-server run dev
pnpm --filter @workspace/rotapilot run dev
```

O workspace já tem workflows para a API e para o site. O login usa Clerk; a configuração do projeto injeta as chaves necessárias. A API usa o PostgreSQL de desenvolvimento configurado no workspace.

Para checar os tipos e gerar uma versão de produção:

```sh
pnpm --filter @workspace/rotapilot run typecheck
pnpm --filter @workspace/api-server run typecheck
PORT=5000 BASE_PATH=/ pnpm --filter @workspace/rotapilot run build
```

O build do Vite exige `PORT` e `BASE_PATH`, inclusive fora do workflow.

## Demonstração

1. Crie uma conta ou entre.
2. No painel, selecione **Carregar demonstração** para criar cinco encomendas e três lançamentos fictícios; todos são identificados como `DEMO`.
3. Planeje a rota, confira os pontos no mapa, inicie o turno e registre cada resultado.
4. Registre os quilômetros reais no encerramento apenas se souber o valor.
5. Confira o resumo do período e exporte o CSV.

Os dados DEMO entram nos totais e nos relatórios. O painel e o financeiro mostram avisos enquanto esses registros existirem; o CSV também informa quando inclui dados fictícios.

## Encomendas por CSV

O MVP aceita CSV separado por vírgulas. Cabeçalhos reconhecidos:

```text
trackingCode,recipient,address,district,city,carrier,latitude,longitude
```

Endereço e cidade são necessários. Destinatário, código, bairro e transportadora são opcionais. As coordenadas são necessárias para incluir uma encomenda no otimizador. Também é possível selecionar um ponto no mapa para preencher latitude e longitude; o endereço não é geocodificado automaticamente.

## Como o otimizador funciona

O perfil disponível calcula a distância geográfica entre as coordenadas (fórmula de Haversine), escolhe uma ordem inicial por vizinho mais próximo e tenta reduzi-la com 2-opt. A distância exibida é uma estimativa em linha reta entre pontos, não a distância percorrida em ruas.

O mapa interativo usa tiles do OpenStreetMap. A linha entre os marcadores mostra apenas a ordem das paradas, não um trajeto viário. A execução abre o ponto atual no Google Maps para navegação externa.

Este MVP não tem geocodificação de endereços, rotas por ruas, trânsito ao vivo, pedágios, dados de risco, OCR/câmera ou importação de XLSX. Para uso em produção, escolha um provedor de mapas apropriado e respeite a política de uso e atribuição do OpenStreetMap.

## Dados e privacidade

As rotas, encomendas, perfil e lançamentos ficam associados ao usuário autenticado. A API filtra as operações pelo usuário do Clerk. O nome de quem recebe é opcional; guarde apenas os dados necessários para a entrega.

Valores são armazenados como centavos inteiros. Combustível e outros custos não são estimados automaticamente. Se a forma e o valor de remuneração forem configurados no perfil, a conclusão das entregas/rota pode criar lançamentos de entrada; valores não configurados precisam ser registrados manualmente.

## Estrutura relacionada

- `src/App.tsx` — telas e fluxos do site.
- `src/index.css` — estilos e componentes visuais.
- `../../lib/api-spec/openapi.yaml` — contrato de API.
- `../../lib/db/src/schema/delivery.ts` — tabelas de operação e financeiro.
- `../api-server/src/routes/` — endpoints da API.
