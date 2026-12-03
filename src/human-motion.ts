import type { Creature } from './ecosystem';

export type HumanMotion='idle'|'walk'|'run'|'flee'|'climb'|'hide'|'eat'|'sleep'|'angry'|'fight'|'kill'|'laugh'|'dance'|'cry'|'sad'|'scold'|'chop'|'work';

type MotionState=Pick<Creature,'action'|'moving'|'perch'|'hidden'|'gesture'> & Partial<Pick<Creature,'stress'>>;

export function humanMotion(c:MotionState,child:boolean,leaving=false):HumanMotion{
  if(leaving)return 'sleep';
  if(c.gesture?.kind==='kill')return 'kill';
  if(c.action==='flee')return 'flee';
  if(c.action==='hide')return c.hidden?'hide':'flee';
  if(c.action==='climb')return c.moving&&c.perch===undefined?'walk':'climb';
  if(c.action==='contest')return c.moving?'angry':'fight';
  if(c.action==='hunt')return c.moving?'run':'fight';
  if(c.action==='sleep'&&!c.moving)return 'sleep';
  if(c.gesture?.kind==='grief')return child?'cry':'sad';
  if(c.gesture?.kind==='warning')return 'scold';
  if(c.action==='celebrate')return 'dance';
  if(c.action==='play')return c.moving?'run':'laugh';
  if(c.moving)return 'walk';
  if(c.action==='eat'||c.action==='pantry'||c.action==='cook'||c.action==='scavenge')return 'eat';
  if(c.action==='build'||c.action==='fence'||c.action==='castle'||c.action==='collect')return 'chop';
  if(c.action==='gather'||c.action==='drink'||c.action==='dig'||c.action==='fish'||c.action==='farm')return 'work';
  if((c.stress??0)>.78&&child)return 'cry';
  if((c.stress??0)>.83)return 'sad';
  return 'idle';
}

type Frame={
  lean:number; roll:number; twist:number; nod:number; turn:number; drop:number; lie:number; bounce:number;
  hip:[number,number]; knee:[number,number]; arm:[number,number]; elbow:[number,number]; reach:[number,number];
};

export function motionFrame(kind:HumanMotion,t:number,id:number,elder:number):Frame{
  const gait=(t*(kind==='run'||kind==='flee'?11:7)+id)*(1-elder*.22);
  const step=Math.cos(gait), pulse=Math.sin(t*5+id);
  const p:Frame={lean:0,roll:0,twist:0,nod:0,turn:.045*Math.sin(t*1.8+id),drop:0,lie:0,bounce:0,
    hip:[0,0],knee:[.025,.025],arm:[0,0],elbow:[-.12,-.12],reach:[.1,.1]};
  switch(kind){
    case 'walk': case 'run': case 'flee': case 'angry':{
      const rush=kind==='run'||kind==='flee';
      const stride=(rush?.57:.33)*(1-elder*.30);
      p.hip=[step*stride,-step*stride];p.knee=[Math.max(0,-step)*stride,Math.max(0,step)*stride];
      p.arm=[-step*stride,step*stride];p.elbow=rush?[-.92,-.92]:[-.22,-.22];
      p.lean=rush?.22:kind==='angry'?.23:.025;p.twist=.065*step;p.bounce=(rush?.048:.022)*(1-Math.cos(gait*2));
      if(kind==='flee'){p.turn=.46+Math.sin(t*3)*.29;p.nod=-.10;}
      if(kind==='angry'){p.arm=[-.40,-.40];p.elbow=[-.60,-.60];p.nod=.19;}
      break;
    }
    case 'sleep':
      p.lie=-1.47;p.drop=-.11;p.hip=[-.35,-.58];p.knee=[.50,.73];p.arm=[-.35,-.55];p.elbow=[-.81,-.62];p.nod=.16;
      p.bounce=.008*pulse;break;
    case 'eat':
      p.drop=-.09;p.lean=.24;p.nod=.12+.10*pulse;p.arm=[-.34,-.65-.24*pulse];p.elbow=[-.60,-1.29-.19*pulse];p.knee=[.23,.24];break;
    case 'hide':
      p.drop=-.26;p.lean=.60;p.nod=-.16;p.turn=.36*pulse;p.hip=[-.68,-.75];p.knee=[1.29,1.21];
      p.arm=[-.39,-.47];p.elbow=[-.79,-.61];break;
    case 'climb':
      p.lean=.16;p.nod=-.30;p.arm=[-2.13+.65*step,-2.13-.65*step];
      p.elbow=[-.72,-.72];p.hip=[-.44+.42*step,-.44-.42*step];p.knee=[.66+.39*step,.66-.39*step];break;
    case 'fight': case 'kill':
      p.lean=.23+.15*pulse;p.twist=.20*pulse;p.hip=[-.50,.28];p.knee=[.62,.37];p.drop=-.11;
      p.arm=[-.86,-1.17-.67*pulse];p.elbow=[-1.05,-.57+.43*pulse];
      if(kind==='kill'){p.arm[1]=-1.65-.51*pulse;p.drop=-.19;}
      break;
    case 'laugh':
      p.nod=-.20;p.roll=.10*pulse;p.bounce=.021*Math.abs(pulse);p.arm=[-.42,-.37];p.elbow=[-.85,-.95];break;
    case 'dance':
      p.roll=.19*step;p.twist=.22*pulse;p.bounce=.085*Math.abs(step);
      p.hip=[.26*step,-.26*step];p.knee=[.50*Math.max(0,step),.50*Math.max(0,-step)];
      p.arm=[-1.41-.56*step,-1.41+.56*step];p.elbow=[-.72,-.72];p.reach=[.80,.78];break;
    case 'cry':
      p.lean=.33+.035*pulse;p.nod=.36+.05*Math.sin(t*18);
      p.arm=[-.89,-.94];p.elbow=[-1.45,-1.42];p.drop=-.10;p.hip=[-.31,-.32];p.knee=[.51,.50];break;
    case 'sad':
      p.lean=.31;p.nod=.28;p.arm=[-.05,-.08];p.elbow=[-.29,-.26];break;
    case 'scold':
      p.lean=.14;p.nod=.18+.12*pulse;p.arm=[-.35,-1.17+.16*pulse];p.elbow=[-.56,-.42+.22*pulse];p.reach=[.11,.18];break;
    case 'chop':
      p.lean=.25+.19*pulse;p.twist=-.12+.22*pulse;p.nod=.16;p.drop=-.08;p.hip=[-.27,-.14];p.knee=[.36,.24];
      p.arm=[-.53,-1.27-1.06*pulse];p.elbow=[-.85,-.52];break;
    case 'work':
      p.lean=.48;p.drop=-.16;p.nod=.18;p.hip=[-.48,-.43];p.knee=[.79,.71];
      p.arm=[-.48-.21*pulse,-.60+.19*pulse];p.elbow=[-.39,-.37];break;
  }
  return p;
}
