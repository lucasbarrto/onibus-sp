/** Tipo de trajeto que a pessoa quer: só ônibus, ou ônibus, trem e metrô (vazio). Trem e metrô valem como uma coisa só. */
export type Modo = "" | "onibus";
export interface Coord { lat: number; lon: number }
/** Metrô ou trem. Sem `modo`, é ônibus. */
export type Trilho = "metro" | "trem";
export interface Ponto extends Coord { id: string; nome: string; referencia?: string }
export interface PontoPerto extends Ponto { distancia: number; modo?: Trilho }
export interface Lugar extends Coord { nome: string; detalhe: string; /** Lugar grande, com entradas conhecidas. */ area?: string }
/** Portão ou entrada de um lugar grande. `aproximada`: o mapa não tem o portão, só a rua que passa ali. */
export interface Entrada extends Coord { nome: string; aproximada?: boolean }

export interface Chegada {
  linha: string;
  destino: string;
  /** Sentido da SPTrans: 1 vai para o terminal principal, 2 para o secundário. */
  sentido: 1 | 2;
  /** Minutos até chegar, a partir de agora. */
  minutos: number;
  aoVivo: boolean;
  modo?: Trilho;
  cor?: string;
  veiculo?: { prefixo: string; acessivel: boolean } & Coord;
}

export interface Trecho {
  tipo: "a-pe" | "onibus" | "trilho";
  modo?: Trilho;
  /** O horário é de um ônibus que já está vindo. */
  aoVivo?: boolean;
  de: string;
  para: string;
  inicio: string;
  fim: string;
  minutos: number;
  metros?: number;
  linha?: string;
  /** Outras linhas que fazem este mesmo trecho: serve a que passar primeiro. */
  outras?: string[];
  destino?: string;
  cor?: string;
  /** Pontos do embarque até a descida. */
  pontos?: Ponto[];
  /** Ponto onde se embarca. */
  pontoId?: string;
  sentido?: 1 | 2;
  paradas?: number;
  /** Polyline codificada e a precisão usada nela. */
  desenho: { pontos: string; precisao: number };
}
export interface Rota { inicio: string; fim: string; minutos: number; trocas: number; metrosAPe: number; trechos: Trecho[]; /** O primeiro ônibus já está vindo. */ aoVivo?: boolean; /** Por onde entrar no lugar grande (ou sair dele). */ entrada?: Entrada; /** Próximos embarques da mesma rota. */ proximas?: string[] }

/** Linha que passa num ponto e para perto da descida. */
export interface LinhaServe { linha: string; destino: string; sentido: 1 | 2; cor?: string; modo?: Trilho; pontos: Ponto[]; desenho: { pontos: string; precisao: number } }

export interface Sentido { inicio: string; destino: string }
export interface LinhaCatalogo { id: string; nome: string; cor: string; sentidos: Sentido[] }
export interface Itinerario {
  linha: string;
  destino: string;
  /** Sentido usado pela SPTrans: 1 ou 2. */
  sentidoSptrans: 1 | 2;
  pontos: Ponto[];
  desenho: { pontos: string; precisao: number };
  partidas: string[];
}
export interface Veiculo extends Coord { prefixo: string; acessivel: boolean; visto: string }
