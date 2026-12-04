// マスターモードの高速シミュレーション（P13-05）。倍率は「目標」で、1フレームに計算できる量で実際の倍率が決まる。
// 島の個体はいつも固定の時間刻みで進め（5倍まで0.075秒、それより速いと留守の早送りと同じ0.35秒）、
// フレーム時間を何倍にもするような大きな刻みは使わない。島の外の地域個体群は最大30秒刻みで進める。
import { CATCHUP_DT } from './catchup';

/** 速度の選択肢。0は一時停止、Infinity は描画なしの最大速度。 */
export const SPEEDS=[0,1,2,5,10,50,100,500,1000,Infinity] as const;
export const speedLabel=(speed:number)=>speed===0?'一時停止':speed===Infinity?'最大（描画なし）':`${speed}倍`;
/** 島の個体の時間刻み。 */
export const islandStep=(speed:number)=>speed>5?CATCHUP_DT:.075;
/** 島の外の地域個体群の時間刻み。 */
export const regionStep=(speed:number)=>speed>10?30:5;
/** 1フレームに計算に使う時間（ミリ秒）。描画なしの最大速度では描画の分も計算に回す。 */
export const frameBudget=(speed:number)=>speed===Infinity?45:speed>5?14:8;

/** 実際の倍率を測る（直近約2秒の、シミュレーションの経過÷実際の経過）。 */
export function speedMeter(){
  const samples:{real:number;sim:number}[]=[];
  return {
    add(real:number,sim:number){samples.push({real,sim});while(samples.length>2&&samples[samples.length-1].real-samples[0].real>2000)samples.shift();},
    get(){
      if(samples.length<2)return 0;
      const a=samples[0], b=samples[samples.length-1];
      return b.real>a.real?(b.sim-a.sim)/((b.real-a.real)/1000):0;
    }
  };
}
