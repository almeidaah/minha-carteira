# Minha Carteira

Junta Bitcoin, B3, Revolut, imóveis e veículos em um só total, em reais.

- A página abre sempre em branco. Os dados ficam só na memória da aba.
- Para guardar, clique em **Salvar**: o navegador baixa um arquivo `.money`, cifrado com a sua senha (scrypt e AES-256-GCM). Para continuar depois, clique em **Abrir**.
- Não há cadastro, banco de dados, chave de API nem rastreamento.

## O que sai do navegador

| O quê | Para onde |
|---|---|
| Chave pública do Bitcoin (xpub) | servidor da Trezor, passando por `/api/consulta` |
| Códigos de ações e fundos, e datas para conferir preços | Yahoo Finance, passando por `/api/consulta` |
| Pedido do preço do Bitcoin, com o horário de cada recebimento | Coinbase |
| Pedido do câmbio, se o Yahoo falhar | AwesomeAPI |

O arquivo `.money`, a senha, o Excel da B3, o PDF da Revolut, as quantidades e os valores nunca são enviados. `/api/consulta` só repassa a pergunta: não guarda nem registra nada.

## Usar no computador

```
npm install
npm start
```

Depois, abra http://localhost:4190.

## Testes

```
npm test
```

As chaves públicas que aparecem nos testes são exemplos das especificações do Bitcoin (BIP84 e BIP86).
