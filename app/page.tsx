import Link from "next/link";
import SiteHeader from "./components/site-header";
import BrandMark from "./components/brand-mark";
import { getCurrentUser } from "./lib/auth";

export const dynamic = "force-dynamic";

const primaryHref = (loggedIn: boolean) => loggedIn ? "/assinar" : "/criar-conta";

export default async function LandingPage() {
  const user = await getCurrentUser();
  const ctaHref = primaryHref(Boolean(user));

  return (
    <div className="marketing-shell enterprise-marketing">
      <SiteHeader user={user} />

      <main>
        <section className="enterprise-hero">
          <div className="hero-copy">
            <span className="marketing-kicker">PLANEJAMENTO DE CORTE PARA MARCENARIA</span>
            <h1>Transforme cada chapa em um plano de produção preciso.</h1>
            <p>
              Organize peças, teste encaixes, considere a espessura da serra e gere um
              projeto técnico claro antes de iniciar o corte.
            </p>
            <div className="hero-actions">
              <Link className="site-button large" href={ctaHref}>
                {user ? "Contratar acesso" : "Começar agora"}<span aria-hidden="true">→</span>
              </Link>
              <a className="site-button ghost large" href="#como-funciona">Conhecer o processo</a>
            </div>
            <div className="hero-commercial-note">
              <strong>R$ 49,90</strong>
              <span>30 dias de acesso · pagamento único · sem renovação automática</span>
            </div>
          </div>

          <div className="planning-preview" aria-label="Exemplo ilustrativo de um plano de corte">
            <div className="preview-toolbar">
              <div>
                <span className="preview-status" />
                <span>PLANO VALIDADO</span>
              </div>
              <b>275 × 185 cm <i /> MDF 18 mm</b>
            </div>
            <div className="preview-body">
              <div className="preview-side">
                <span>CHAPA 01</span>
                <strong>Mapa de produção</strong>
                <dl>
                  <div><dt>Origem</dt><dd>Superior esquerda</dd></div>
                  <div><dt>Lâmina</dt><dd>3 mm</dd></div>
                  <div><dt>Rotação</dt><dd>Permitida</dd></div>
                </dl>
                <small><i /> Medidas em escala</small>
              </div>
              <div className="preview-canvas">
                <div className="preview-drawing">
                  <span className="preview-dimension dimension-width">275 cm</span>
                  <span className="preview-dimension dimension-height">185 cm</span>
                  <div className="preview-sheet">
                    <div className="cut-piece cut-one"><b>A1</b><span>70 × 65</span></div>
                    <div className="cut-piece cut-two"><b>A2</b><span>70 × 65</span></div>
                    <div className="cut-piece cut-three"><b>B1</b><span>100 × 45</span></div>
                    <div className="cut-piece cut-four"><b>C1</b><span>35 × 70</span></div>
                    <div className="cut-piece cut-five"><b>C2</b><span>35 × 70</span><em>↻</em></div>
                  </div>
                </div>
                <div className="preview-scale"><span>0,0</span><span>Exemplo técnico proporcional</span></div>
              </div>
            </div>
            <div className="preview-footer">
              <span><i /> Geometria conferida</span>
              <span>Perda da serra considerada</span>
              <span>Pronto para produção</span>
            </div>
          </div>
        </section>

        <section className="assurance-strip" aria-label="Recursos principais">
          <span>Rotação configurável</span>
          <span>Compensação da serra</span>
          <span>Cotas de posicionamento</span>
          <span>Projeto para impressão</span>
        </section>

        <section className="marketing-section enterprise-workflow" id="como-funciona">
          <div className="section-heading left-aligned">
            <span className="marketing-kicker">FLUXO DE TRABALHO</span>
            <h2>Da lista de peças ao plano de corte.</h2>
            <p>Um processo direto, pensado para reduzir improvisos na oficina.</p>
          </div>
          <div className="workflow-grid enterprise-grid">
            <article><span>01</span><h3>Configure a chapa</h3><p>Informe dimensões, margem, espessura da lâmina e custo do material.</p></article>
            <article><span>02</span><h3>Cadastre as peças</h3><p>Adicione medidas, quantidades, identificação e permissão de rotação.</p></article>
            <article><span>03</span><h3>Gere o plano</h3><p>O sistema avalia combinações e organiza as peças dentro da chapa.</p></article>
            <article><span>04</span><h3>Execute com clareza</h3><p>Consulte o desenho cotado, a ordem de cortes e o projeto exportado.</p></article>
          </div>
        </section>

        <section className="marketing-section enterprise-features" id="recursos">
          <div className="feature-intro">
            <span className="marketing-kicker">CONTROLE TÉCNICO</span>
            <h2>Informação útil para decidir e produzir.</h2>
            <p>
              O RendeChapa reúne os parâmetros do projeto e apresenta o plano de forma
              visual, com medidas que podem ser conferidas antes do primeiro corte.
            </p>
          </div>
          <div className="feature-cards">
            <article><span>01</span><h3>Encaixe orientado</h3><p>Peças podem ser giradas quando o projeto permitir, ampliando as possibilidades de arranjo.</p></article>
            <article><span>02</span><h3>Perda de serra</h3><p>A largura informada para a lâmina entra no planejamento das separações entre peças.</p></article>
            <article><span>03</span><h3>Leitura dimensional</h3><p>O desenho apresenta identificação, dimensões e referências de posicionamento.</p></article>
            <article><span>04</span><h3>Documento de produção</h3><p>O projeto pode ser consultado ou impresso para acompanhar o trabalho na oficina.</p></article>
          </div>
        </section>

        <section className="precision-section" id="resultado">
          <div className="precision-copy">
            <span className="marketing-kicker light">DECISÃO EXPLICADA</span>
            <h2>Você vê o plano e entende os critérios usados.</h2>
            <p>
              A análise apresenta o uso de chapas, as peças rotacionadas, a perda estimada
              e a sequência de execução. Assim, o marceneiro confere o resultado antes de
              levar o projeto para a máquina.
            </p>
            <ul>
              <li>Prioridade para completar a chapa em uso</li>
              <li>Validação de medidas e sobreposições</li>
              <li>Sobras identificadas para reaproveitamento</li>
            </ul>
          </div>
          <div className="precision-panel" aria-label="Resumo dos critérios do plano">
            <span>CRITÉRIOS DO PROJETO</span>
            <div><b>01</b><p><strong>Quantidade de chapas</strong><small>Visão do consumo previsto para o projeto.</small></p></div>
            <div><b>02</b><p><strong>Aproveitamento</strong><small>Percentual calculado para cada chapa utilizada.</small></p></div>
            <div><b>03</b><p><strong>Sequência técnica</strong><small>Orientação para acompanhar a execução dos cortes.</small></p></div>
          </div>
        </section>

        <section className="pricing-section" id="preco">
          <div className="pricing-copy">
            <span className="marketing-kicker">ACESSO POR PERÍODO</span>
            <h2>Use quando tiver projetos para planejar.</h2>
            <p>
              Não há assinatura automática. Cada pagamento libera um novo período de
              30 dias; ao terminar, você decide se quer renovar o acesso.
            </p>
          </div>
          <div className="pricing-card">
            <div className="pricing-card-head">
              <span>PLANO RENDECHAPA</span>
              <small>Pagamento único</small>
            </div>
            <div className="price-line"><sup>R$</sup><strong>49,90</strong><span>/ 30 dias</span></div>
            <ul>
              <li>Ferramenta completa de plano de corte</li>
              <li>Projetos salvos neste dispositivo</li>
              <li>Exportação do projeto técnico</li>
              <li>Sem renovação ou cobrança automática</li>
            </ul>
            <Link className="site-button large full" href={ctaHref}>
              {user ? "Liberar 30 dias de acesso" : "Criar conta e contratar"}<span aria-hidden="true">→</span>
            </Link>
            <p>Ao fim do período, a ferramenta é bloqueada até um novo pagamento.</p>
          </div>
        </section>

        <section className="faq-section" id="duvidas">
          <div className="section-heading left-aligned">
            <span className="marketing-kicker">DÚVIDAS FREQUENTES</span>
            <h2>Informação clara antes da compra.</h2>
          </div>
          <div className="faq-list">
            <details open><summary>O pagamento é uma assinatura?</summary><p>Não. É um pagamento único que libera 30 dias de uso, sem renovação automática.</p></details>
            <details><summary>O que acontece quando os 30 dias terminam?</summary><p>O acesso à ferramenta é bloqueado. Sua conta permanece disponível e você pode liberar um novo período fazendo outro pagamento.</p></details>
            <details><summary>Posso girar as peças no plano?</summary><p>Sim. A rotação pode ser permitida ou bloqueada conforme a necessidade de cada peça.</p></details>
            <details><summary>O plano considera a espessura da serra?</summary><p>Sim. Você informa a largura da lâmina para que o espaço consumido pelo corte seja considerado no projeto.</p></details>
          </div>
        </section>

        <section className="final-cta enterprise-final">
          <div>
            <span className="marketing-kicker light">RENDECHAPA</span>
            <h2>Planeje antes de cortar.</h2>
            <p>Crie sua conta e libere 30 dias de acesso por R$ 49,90.</p>
          </div>
          <Link className="site-button large copper" href={ctaHref}>
            {user ? "Contratar acesso" : "Começar agora"}<span aria-hidden="true">→</span>
          </Link>
        </section>
      </main>

      <footer className="site-footer enterprise-footer">
        <div className="site-brand">
          <BrandMark className="site-brand-mark" />
          <span><b>RendeChapa</b><small>Planejamento de corte profissional</small></span>
        </div>
        <p>© 2026 RendeChapa. Ferramenta de apoio ao planejamento de corte.</p>
        <a href="mailto:comercial@rendechapa.com.br">comercial@rendechapa.com.br</a>
      </footer>
    </div>
  );
}
