# Meu Patrimônio

Um painel pessoal que junta Bitcoin, B3, Revolut, imóveis, veículos e reservas em um só total, em reais.

Não há cadastro nem banco de dados. A página abre sempre em branco e só mostra algo depois que você importa os seus dados ou abre o seu arquivo `.money`.

## O que ele faz

- **Total em reais**, com o câmbio do dia, e a parte de cada classe no patrimônio.
- **Posição**: lista de todos os ativos, que você pode ordenar.
- **Evolução**: você grava o patrimônio quando quiser e vê o gráfico ao longo do tempo.
- **Ocultar valores**: o botão do olho desfoca todos os números do patrimônio.
- **Dicas**: o botão **?** de cada cartão explica como importar.
- **Total em real, euro ou dólar**: o botão **R$ | € | US$**, ao lado de "Meu patrimônio", mostra o total na moeda escolhida, pela cotação do dia. Cartões, gráfico, tabela e Evolução não mudam. O navegador lembra a última escolha.
- **Português e inglês**: o botão **PT | EN**, no topo, troca o idioma na hora, sem perder o que está aberto. O mesmo `.money` funciona nos dois.

## De onde vêm os dados

| Fonte | Como importar | Atualização |
|---|---|---|
| Bitcoin | chave pública (xpub, ypub ou zpub), uma ou mais contas | saldo e preço automáticos |
| B3 | Excel de Posição da Área do Investidor | bolsa com preço do dia; renda fixa e Tesouro com o valor do arquivo |
| Revolut | PDF "Account statement" de ações, em inglês | preço do dia |
| Imóveis e veículos | valor informado por você (imóvel em real, veículo em euro) | manual |
| Reservas | quantia informada por você, em real, euro ou dólar | câmbio automático |

## Como usar

1. Clique em **Abrir** e escolha o seu `.money`. Na primeira vez, comece pelos cartões.
2. Importe ou altere o que quiser.
3. Clique em **Salvar**. O navegador baixa um novo `.money`, e você guarda onde preferir.
4. Clique em **Limpar** para tirar tudo da tela. O arquivo no seu computador não muda.

Nada é salvo sozinho: se fechar a aba sem salvar, as alterações se perdem. O `.money` é cifrado com a sua senha (scrypt e AES-256-GCM). Sem ela, não há como abrir o arquivo nem recuperá-lo.

## O que sai do navegador

| O quê | Para onde |
|---|---|
| Endereços das contas de Bitcoin, calculados no navegador | mempool.space e, se ele recusar ou demorar, blockstream.info |
| Códigos de ações e fundos, e datas para conferir preços | Yahoo Finance, passando por `/api/consulta` |
| Pedido do preço atual do Bitcoin | Coinbase e, se ela falhar ou demorar, mempool.space e Yahoo Finance |
| Horário de cada recebimento, para o preço médio | Coinbase e, se ela falhar, Yahoo Finance (só o dia) |
| Pedido do câmbio, se o Yahoo falhar | AwesomeAPI |

A chave pública do Bitcoin, o arquivo `.money`, a senha, o Excel da B3, o PDF da Revolut, as quantidades e os valores nunca são enviados. `/api/consulta` só repassa a pergunta: não guarda nem registra nada. O projeto não usa nenhuma chave de API.

## Rodar no computador

Precisa do Node 22 ou mais novo.

```
npm install
npm start
```

Depois, abra http://localhost:4190. Para rodar os testes, use `npm test`.

## Publicar na Vercel

Importe o repositório e clique em Deploy, sem mudar nenhuma opção: o `vercel.json` já traz tudo.

## Organização do código

| Pasta | O que tem |
|---|---|
| `publico/` | a página: HTML, estilo e tela |
| `lib/` | leitura dos arquivos, cálculos, cotações e o formato `.money` |
| `api/` | a única função que roda no servidor, a `/api/consulta` |
| `testes/` | testes automáticos, só com dados inventados |

As chaves públicas que aparecem nos testes são exemplos das especificações do Bitcoin (BIP84 e BIP86).
