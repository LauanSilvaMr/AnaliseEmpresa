/* Controlador do shell ADTIS (x-dc).
   A Visão Geral agora é React/TypeScript (src/features/overview, empacotada em src/shell/overview-app.js)
   e é montada em #adtis-overview-root. O contrato de dados continua o mesmo, atendido pela app React:
     - entrada: window.DISEC_DADOS | window.DISEC.setDados(d) | window.DISEC.setRegras(r)
                | postMessage {tipo:'disec:dados',dados} / {tipo:'disec:regras',regras}
     - saída:   CustomEvent 'disec:acao' / 'disec:regras' (também repassados ao parent via postMessage)
   Este componente só sinaliza que o template do shell está no DOM ('adtis:shell-mounted'). */
class Component extends DCLogic {
  componentDidMount(){
    requestAnimationFrame(()=>window.dispatchEvent(new Event('adtis:shell-mounted')));
  }
  renderVals(){
    return {};
  }
}
