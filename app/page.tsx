import Link from "next/link";
import SiteHeader from "./components/site-header";
import { getCurrentUser } from "./lib/auth";

export const dynamic = "force-dynamic";

export default async function LandingPage() {
  const user = await getCurrentUser();
  return <div className="marketing-shell">
    <SiteHeader user={user} />
    <main>
      <section className="hero-section">
        <div className="hero-copy">
          <span className="marketing-kicker">PLANO DE CORTE PARA MARCENARIA</span>
          <h1>Faça a chapa render.<br /><em>Antes do primeiro corte.</em></h1>
          <p>Transforme sua lista de peças em um plano de corte preciso, com rotação inteligente, sequência de execução, custos e aproveitamento real da chapa.</p>
          <div className="hero-actions">
            <Link className="site-button large" href={user ? "/ferramenta" : "/criar-conta"}>{user ? "Abrir meu projeto" : "Criar plano de corte"}<span>→</span></Link>
            <a className="site-button ghost large" href="#como-funciona">Ver como funciona</a>
          </div>
          <div className="hero-trust"><span><b>✓</b> Giro automático de peças</span><span><b>✓</b> Compensação da serra</span><span><b>✓</b> Projeto para impressão</span></div>
        </div>
        <div className="hero-visual" aria-label="Exemplo de plano de corte otimizado">
          <div className="visual-top"><span>PLANO 01 · MDF 18 MM</span><b>87,4% aproveitado</b></div>
          <div className="sheet-preview">
            <div className="piece piece-a"><b>Porta A1</b><span>70 × 65</span></div>
            <div className="piece piece-b"><b>Porta A2</b><span>70 × 65</span></div>
            <div className="piece piece-c"><b>Tampo B1</b><span>100 × 45</span></div>
            <div className="piece piece-d"><b>Lateral C1</b><span>35 × 70</span></div>
            <div className="piece piece-e"><b>Lateral C2</b><span>35 × 70</span></div>
            <div className="sheet-measure horizontal">275 cm</div><div className="sheet-measure vertical">185 cm</div>
          </div>
          <div className="visual-bottom"><span><i /> Peças posicionadas: <b>17/17</b></span><span>Perda estimada: <b>12,6%</b></span></div>
        </div>
      </section>

      <section className="numbers-strip"><div><b>1</b><span>chapa necessária no exemplo</span></div><div><b>17</b><span>peças posicionadas</span></div><div><b>0,3 cm</b><span>de espessura da serra considerada</span></div><div><b>100%</b><span>das peças validadas</span></div></section>

      <section className="marketing-section workflow" id="como-funciona">
        <div className="section-heading"><span className="marketing-kicker">DO PEDIDO AO CORTE</span><h2>Um processo claro para quem precisa produzir.</h2><p>Você informa o que precisa. O RendeChapa organiza a execução.</p></div>
        <div className="workflow-grid">
          <article><span>01</span><h3>Informe a chapa</h3><p>Cadastre largura, altura, margem, espessura da serra e custo do material.</p></article>
          <article><span>02</span><h3>Liste as peças</h3><p>Adicione nome, medidas, quantidade e escolha se a peça pode girar.</p></article>
          <article><span>03</span><h3>Otimize</h3><p>O sistema testa combinações e prioriza completar a chapa aberta.</p></article>
          <article><span>04</span><h3>Leve para a máquina</h3><p>Baixe o projeto com cotas, identificação e ordem técnica dos cortes.</p></article>
        </div>
      </section>

      <section className="marketing-section features" id="recursos">
        <div className="feature-intro"><span className="marketing-kicker">CONTROLE DE PRODUÇÃO</span><h2>Mais do que encaixar retângulos.</h2><p>O plano considera o que acontece na oficina: largura da lâmina, orientação das peças, sobras utilizáveis e sequência de corte.</p><Link className="inline-cta" href={user ? "/ferramenta" : "/criar-conta"}>Testar com minhas medidas <span>→</span></Link></div>
        <div className="feature-list">
          <article><i>↻</i><div><h3>Rotação inteligente</h3><p>Gira peças quando permitido para encontrar combinações melhores.</p></div></article>
          <article><i>≡</i><div><h3>Cortes guilhotinados</h3><p>Gera uma lógica de execução compatível com o trabalho de seccionamento.</p></div></article>
          <article><i>⌖</i><div><h3>Coordenadas precisas</h3><p>Mostra posição, dimensão acabada e centro da lâmina para cada corte.</p></div></article>
          <article><i>↓</i><div><h3>Projeto exportável</h3><p>Entrega um documento técnico pronto para consultar e imprimir.</p></div></article>
        </div>
      </section>

      <section className="result-section" id="resultado"><div className="result-card"><span className="marketing-kicker light">POR QUE ESTE PLANO?</span><h2>A decisão vem acompanhada da explicação.</h2><p>Veja quantas chapas foram usadas, o aproveitamento de cada uma, quais peças giraram, o total de cortes e as sobras com potencial de reaproveitamento.</p><div className="result-tags"><span>Menor número de chapas</span><span>Chapa atual preenchida primeiro</span><span>Perda de serra calculada</span></div></div><div className="result-metrics"><div><small>APROVEITAMENTO</small><b>87,4%</b><span>Acima da meta de 80%</span></div><div><small>ECONOMIA ESTIMADA</small><b>R$ 240</b><span>Uma chapa evitada</span></div><div><small>VALIDAÇÃO</small><b>17/17</b><span>Peças sem sobreposição</span></div></div></section>

      <section className="final-cta"><div><span className="marketing-kicker">COMECE AGORA</span><h2>Sua próxima chapa pode render mais.</h2><p>Monte o plano antes de ligar a máquina.</p></div><Link className="site-button large" href={user ? "/ferramenta" : "/criar-conta"}>{user ? "Abrir ferramenta" : "Criar minha conta"}<span>→</span></Link></section>
    </main>
    <footer className="site-footer"><div className="site-brand"><span className="site-brand-mark">RC</span><span><b>RendeChapa</b><small>Plano de corte profissional</small></span></div><p>© 2026 RendeChapa. Ferramenta de apoio ao planejamento de corte.</p><a href="mailto:comercial@rendechapa.com.br">comercial@rendechapa.com.br</a></footer>
  </div>;
}
