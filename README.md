# RendeChapa

RendeChapa é uma ferramenta web para criar planos técnicos de corte de chapas para marcenaria. O sistema considera dimensões da chapa, refilo, espessura da serra, rotação permitida e quantidades para encontrar uma disposição válida com bom aproveitamento.

## Recursos

- otimização de múltiplas chapas com rotação controlada;
- coordenadas absolutas e regulagens locais de corte;
- sequência guilhotinada com compensação da espessura da lâmina;
- visualização técnica em escala proporcional;
- exportação do projeto em PNG e CSV;
- estimativa de material, comprimento de corte e custo;
- projetos salvos localmente no navegador.

## Executar localmente

Requer Node.js `>=22.13.0`.

```bash
npm install
npm run dev
```

Validação completa:

```bash
npm test
npm run lint
```

## VPS e Docker

O projeto está preparado para `rendechapa.com.br` em uma VPS com Docker, em um slot isolado para não interferir com outros sites hospedados no mesmo servidor. Consulte [DEPLOY_VPS.md](DEPLOY_VPS.md).

## Observação de produção

O desenho é uma representação proporcional. Para fabricação, use as cotas, coordenadas e regulagens numéricas geradas pelo sistema, confirme as configurações da máquina e faça uma conferência operacional antes do primeiro corte.

## Licença

Nenhuma licença de uso ou redistribuição foi concedida neste repositório. Todos os direitos permanecem reservados ao proprietário do projeto.
