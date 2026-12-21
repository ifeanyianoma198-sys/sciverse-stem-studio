import{J as e,K as t,X as n,f as r,l as i,p as a}from"./vendor-three-zx8dc4yn.js";var o=[[[-168,66],[-161,71],[-141,70],[-126,71],[-110,74],[-95,74],[-82,70],[-78,63],[-85,62],[-92,59],[-93,55],[-82,52],[-79,55],[-77,61],[-64,60],[-56,52],[-60,46],[-67,45],[-70,42],[-76,36],[-81,30],[-80,25],[-82,26],[-84,30],[-90,29],[-97,26],[-96,19],[-90,21],[-87,21],[-88,16],[-83,15],[-83,10],[-78,8],[-80,7],[-85,10],[-92,14],[-105,19],[-110,24],[-114,31],[-117,32],[-122,37],[-124,42],[-124,49],[-131,55],[-138,59],[-150,60],[-162,55],[-166,60]],[[-96,74],[-78,73],[-62,67],[-66,63],[-77,64],[-85,68],[-94,71]],[[-86,82],[-64,82],[-76,76],[-88,77]],[[-70,77],[-46,83],[-20,81],[-18,74],[-25,68],[-43,60],[-52,65],[-56,72]],[[-24,66],[-14,66],[-14,64],[-23,64]],[[-85,22],[-75,20],[-74,21],[-83,23]],[[-74,20],[-68,18.5],[-69,19.8],[-73.5,20]],[[-78,9],[-72,12],[-62,10],[-50,1],[-35,-6],[-38,-14],[-41,-22],[-48,-26],[-53,-34],[-62,-40],[-66,-46],[-69,-54],[-74,-52],[-74,-42],[-71,-30],[-70,-18],[-77,-12],[-81,-5],[-79,2]],[[-17,15],[-16,22],[-10,30],[-6,36],[4,37],[11,37],[12,33],[20,31],[32,31.5],[34,28],[41,15],[43,12],[51,12],[47,4],[40,-3],[40,-11],[35,-20],[33,-26],[28,-33],[19,-35],[16,-29],[13,-18],[12,-6],[9,4],[2,6],[-8,5],[-14,9]],[[44,-25],[47,-25],[50,-14],[48,-12],[44,-18]],[[-9,37],[-9,43],[-2,43.5],[-4.5,48],[2,51],[8,54],[9,57],[11,59],[5,61],[12,66],[20,70],[30,71],[41,67],[58,69],[72,73],[98,77],[118,74],[142,72],[170,69],[178,66],[162,60],[160,52],[156,51],[154,58],[140,56],[136,44],[129,40],[129,35],[126,36],[122,39],[119,35],[122,30],[117,23],[109,20],[109,12],[104,8],[104,2],[101,2],[98,10],[96,16],[91,22],[85,19],[80,12],[78,8],[72,20],[67,25],[60,25],[56,26],[51,24],[55,22],[59,22],[53,15],[44,13],[39,22],[35,29],[36,36],[27,37],[26,41],[23,38],[20,39],[16,40],[18,41],[14,44],[12,41],[10,44],[5,43],[0,39],[-5,36]],[[-5.5,50],[-3,51.5],[-5,55],[-6,58.5],[-2,58],[-1.5,54],[1.5,52.5],[1,51]],[[-10,52],[-6.5,52],[-6,55],[-9.5,54.5]],[[130,32],[134,34],[140,36],[141.5,41],[145,44],[142,45],[139.5,40],[135,36],[130,34]],[[79.8,9.6],[81.8,7.6],[80.6,6],[79.7,7.4]],[[120.2,22],[121.9,25],[120.9,24.8],[120.1,23]],[[120,18],[123,14],[126,8],[124,6],[121,10],[120,14]],[[95,5],[100,1],[105,-6],[102,-4],[97,2]],[[105.5,-6.5],[114.5,-8.2],[114,-7.2],[106,-6]],[[109,1],[117,6],[118.5,2],[116,-3.5],[111,-3],[109,-1]],[[119,-5],[122,-4],[125,1],[121,1],[119,-2]],[[131,-1],[141,-3],[150,-10],[144,-9],[137,-6],[132,-3]],[[114,-22],[122,-17],[131,-12],[137,-14],[142,-11],[146,-18],[153,-26],[150,-37],[144,-38.5],[137,-35],[130,-32],[122,-34],[115,-34],[114,-28]],[[144.5,-41],[148,-41],[147.5,-43.5],[145,-43]],[[172.5,-34.5],[178.5,-37.5],[175,-41.5],[173,-39]],[[167,-46],[174,-41.5],[171,-44],[168,-46]],[[-180,-72],[-150,-76],[-125,-73],[-95,-72],[-70,-68],[-60,-63],[-55,-66],[-45,-76],[-20,-74],[10,-70],[45,-68],[75,-69],[105,-66],[140,-67],[168,-72],[172,-77],[180,-76],[180,-90],[-180,-90]]],s=[[[-5.5,36],[5,42],[10,44],[14,41],[19,40],[23,38],[26,40],[35,36.5],[32,31.2],[20,31],[11,36.8]],[[32.5,30],[35,29],[43,13],[41,14.5],[34,27.5]],[[48,30],[56,26.5],[55,25],[50,26],[49,29]],[[28,42],[33,46],[41.5,42],[38,41],[30,41]],[[47,45],[53,46],[54,37],[49,37]],[[-94,62],[-80,62],[-78,55],[-82,52],[-92,58]],[[-92,47],[-84,46.5],[-82,43],[-76,44],[-82,42],[-88,42],[-91,46.5]]];function c(e,t,n,r){return[(e+180)/360*n,(90-t)/180*r]}function l(e,t,n,r,i){e.fillStyle=i;for(let i of t){if(i.length<3)continue;e.beginPath();let[t,a]=c(i[0][0],i[0][1],n,r);e.moveTo(t,a);for(let t=1;t<i.length;t++){let[a,o]=c(i[t][0],i[t][1],n,r);e.lineTo(a,o)}e.closePath(),e.fill()}}function u(e,t){let n=document.createElement(`canvas`);n.width=e,n.height=t;let r=n.getContext(`2d`);r.fillStyle=`#000000`,r.fillRect(0,0,e,t),l(r,o,e,t,`#FFFFFF`),l(r,s,e,t,`#000000`);let i=document.createElement(`canvas`);i.width=e,i.height=t;let a=i.getContext(`2d`);a.filter=`blur(3.2px)`,a.drawImage(n,0,0);let c=document.createElement(`canvas`);c.width=e,c.height=t;let u=c.getContext(`2d`);u.filter=`blur(9px)`,u.drawImage(n,0,0);let d=a.getImageData(0,0,e,t).data,f=u.getImageData(0,0,e,t).data,p=e*t,m=new Float32Array(p),h=new Float32Array(p);for(let e=0;e<p;e++)m[e]=d[e*4]/255,h[e]=f[e*4]/255;return{landMask:m,shelfGlow:h}}function d(e,t){let n=0,r=.35,i=0,a=0;if(e>-17&&e<62&&t>13&&t<34){let e=Math.exp(-(((t-23.5)/8.5)**2));n=Math.max(n,.96*e)}if(e>55&&e<114&&t>36&&t<48&&(n=Math.max(n,.72)),e>116&&e<142&&t>-31&&t<-19&&(n=Math.max(n,.88)),e>-118&&e<-102&&t>23&&t<37&&(n=Math.max(n,.78)),e>14&&e<26&&t>-28&&t<-17&&(n=Math.max(n,.74)),e>-76&&e<-48&&t>-14&&t<7&&(r=.96),e>9&&e<31&&t>-7&&t<6&&(r=.92),e>95&&e<148&&t>-9&&t<18&&(r=.9),e>68&&e<103&&t>26&&t<40&&(i=.95),e>-77&&e<-66&&t>-50&&t<10){let t=Math.exp(-(((e+70)/3.5)**2));i=Math.max(i,.85*t)}return e>-125&&e<-104&&t>20&&t<60&&(i=Math.max(i,.68)),e>5&&e<16&&t>45&&t<48.5&&(i=Math.max(i,.7)),e>34&&e<42&&t>5&&t<14&&(i=Math.max(i,.6)),e>-10&&e<40&&t>36&&t<59&&(a=.9),e>-95&&e<-68&&t>26&&t<46&&(a=.85),e>-124&&e<-114&&t>32&&t<49&&(a=.72),e>70&&e<90&&t>9&&t<32&&(a=.92),e>104&&e<142&&t>21&&t<42&&(a=.92),e>-8&&e<15&&t>4&&t<12&&(a=.65),e>29&&e<33&&t>24&&t<31.5&&(a=.88),e>-50&&e<-38&&t>-26&&t<-12&&(a=.68),{aridity:n,lushness:r,mountainBoost:i,cityDensity:a}}function f(e,t,n,r){let i=e*374761393+t*668265263+n*2147483647+r*1597334677|0;return i=(i^i>>>13)*1274126177,i^=i>>>16,(i>>>0)/4294967295}function p(e,t,n){return e+(t-e)*n}function m(e){return e*e*(3-2*e)}function h(e){return e<0?0:e>1?1:e}function g(e,t,n,r){let i=Math.floor(e),a=Math.floor(t),o=Math.floor(n),s=m(e-i),c=m(t-a),l=m(n-o),u=f(i,a,o,r),d=f(i+1,a,o,r),h=f(i,a+1,o,r),g=f(i+1,a+1,o,r),_=f(i,a,o+1,r),v=f(i+1,a,o+1,r),y=f(i,a+1,o+1,r),b=f(i+1,a+1,o+1,r),x=p(u,d,s),S=p(h,g,s),C=p(_,v,s),w=p(y,b,s);return p(p(x,S,c),p(C,w,c),l)}function _(e,t,n,r,i=3){let a=0,o=.5,s=1,c=0;for(let l=0;l<i;l++)a+=o*g(e*s,t*s,n*s,r+l*31),c+=o,o*=.5,s*=2.05;return a/c}function v(e,t,n,r,i=3){let a=0,o=.5,s=1,c=0;for(let l=0;l<i;l++){let i=g(e*s,t*s,n*s,r+l*53),u=1-Math.abs(i*2-1);a+=o*u*u,c+=o,o*=.5,s*=2.1}return a/c}function y(e,t,n=.04,r=.22,i=4){let a=[];for(let o=0;o<e;o++){let e=f(o,1,7,t),s=f(o,2,13,t),c=e*Math.PI*2,l=Math.acos(2*s-1),u=Math.sin(l),d=Math.cos(c)*u,m=Math.cos(l),h=Math.sin(c)*u,g=p(n,r,f(o,3,29,t)**1.85),_=p(.42,.95,f(o,4,41,t));a.push({x:d,y:m,z:h,r:g,depth:_,hasRays:o<i})}return a}function b(e,t,n){let r=t*n,i=new Float32Array(r),a=new Float32Array(r);for(let r=0;r<e.length;r++){let o=e[r],s=Math.asin(Math.max(-1,Math.min(1,o.y))),c=Math.atan2(o.z,o.x);c<0&&(c+=Math.PI*2);let l=o.hasRays?o.r*3.05:o.r*1.42,u=Math.max(-Math.PI*.5,s-l),d=Math.min(Math.PI*.5,s+l),f=Math.max(0,Math.floor((.5-d/Math.PI)*(n-1))),p=Math.min(n-1,Math.ceil((.5-u/Math.PI)*(n-1))),m=Math.abs(s)+l>Math.PI*.45,g=m?Math.PI:Math.min(Math.PI,l/Math.max(.18,Math.cos(s))),_=c/(Math.PI*2),v=g/(Math.PI*2),y=m?t:Math.min(t,Math.ceil(v*2*t)+2),b=m?0:Math.floor((_-v)*t)-1,x=l*l;for(let e=f;e<=p;e++){let r=(.5-e/(n-1))*Math.PI,s=Math.cos(r),c=Math.sin(r),l=e*t;for(let e=0;e<y;e++){let n=((b+e)%t+t)%t,r=n/t*Math.PI*2,u=Math.cos(r)*s,d=c,f=Math.sin(r)*s,p=u-o.x,m=d-o.y,g=f-o.z,_=p*p+m*m+g*g;if(_>x)continue;let v=Math.sqrt(_)/o.r,y=l+n;if(v<.82){let e=v/.82*(v/.82)-1;i[y]+=e*.52*o.depth,o.r>.12&&v<.18&&(i[y]+=(1-v/.18)*.18*o.depth)}else if(v<1.38){let e=h(1-Math.abs((v-.98)/.4));i[y]+=e*.32*o.depth,e*.45>a[y]&&(a[y]=e*.45)}else if(o.hasRays){let e=Math.atan2(m+g*.7,p-g*.5),t=.5+.5*Math.sin(e*9+o.x*17),n=h(1-(v-1.1)/1.95),r=t**3*n*.42;r>a[y]&&(a[y]=r)}}}}return{heightBuf:i,ejectaBuf:a}}function x(n,a,o){let s=new i(n);return s.wrapS=t,s.wrapT=r,s.colorSpace=a?e:``,s.anisotropy=Math.max(1,o),s.needsUpdate=!0,s}function S(e,t){let n=e===`earth`,r=e===`mars`||e===`jupiter`,i=e===`saturn`||e===`mercury`||e===`venus`,a=n?1024:r?640:i?512:384,o=n?512:r?320:i?256:192,s=n?u(a,o):null,c=document.createElement(`canvas`);c.width=a,c.height=o;let l=c.getContext(`2d`),f=l.createImageData(a,o),S=f.data,C=e===`mercury`||e===`venus`||e===`mars`||e===`earth`||e===`jupiter`||e===`pluto`?document.createElement(`canvas`):null,w=C?C.getContext(`2d`):null,T=w?w.createImageData(a,o):null;C&&(C.width=a,C.height=o);let E=e===`earth`||e===`mercury`||e===`mars`?document.createElement(`canvas`):null,D=E?E.getContext(`2d`):null,O=D?D.createImageData(a,o):null;E&&(E.width=a,E.height=o);let k=n?document.createElement(`canvas`):null,A=k?k.getContext(`2d`):null,j=A?A.createImageData(a,o):null;k&&(k.width=a,k.height=o);let M=n?document.createElement(`canvas`):null,N=M?M.getContext(`2d`):null,P=N?N.createImageData(a,o):null;M&&(M.width=a,M.height=o);let F=e===`mercury`?b(y(56,101,.035,.23,6),a,o):e===`mars`?b(y(32,309,.035,.15,2),a,o):e===`pluto`?b(y(20,907,.045,.15,2),a,o):null;for(let t=0;t<o;t++){let n=t/(o-1),r=(.5-n)*Math.PI,i=Math.cos(r),c=Math.sin(r),l=Math.abs(r)/(Math.PI*.5);for(let o=0;o<a;o++){let u=o/a,f=u*Math.PI*2,y=Math.cos(f)*i,b=c,x=Math.sin(f)*i,C=t*a+o,w=C*4,E=128,D=128,k=128,A=128,M=200;if(e===`mercury`&&F){let e=_(y*2.5,b*2.5,x*2.5,11,3),t=g(y*14,b*14,x*14,17),n=F.heightBuf[C],r=F.ejectaBuf[C],i=h(e*.62+t*.28+n*.65),a=p(62,182,i)+r*54;E=a*1.07,D=a*.98,k=a*.87,A=Math.round(h(i+r*.18)*255),M=Math.round(p(208,250,1-i*.42))}else if(e===`venus`){let e=_(y*2.6,b*2.6,x*2.6,23,3),t=b*5.2+e*2.8,n=_(y*5.2+Math.sin(t)*.55,b*9.5,x*5.2+Math.cos(t)*.55,29,3),r=.5+.5*Math.sin(b*11+n*3.5),i=h(n*.62+r*.38);E=p(146,238,i),D=p(84,172,i),k=p(30,86,i),A=Math.round(i*255)}else if(e===`earth`&&s){let e=s.landMask[C],t=s.shelfGlow[C],r=u*360-180,i=(.5-n)*180,a=e+(e>.08&&e<.92?(_(y*14,b*14,x*14,41,2)-.5)*.14:0),o=a>=.48,c=_(y*8.5,b*8.5,x*8.5,67,2);if(r>-68&&r<-18&&i>62&&o||i<-65&&o||l>.87&&(c>.42||l>.925)){let e=p(226,250,c);E=e,D=Math.min(255,e+5),k=Math.min(255,e+11),A=o?176:124,M=196}else if(o){let e=d(r,i),t=v(y*11.5,b*11.5,x*11.5,59,3),n=h((a-.48)/.52),o=h(n*.34+t*.46+e.mountainBoost*.56),s=h(e.aridity*(.74+(1-c)*.45)),u=h(e.lushness*(.72+c*.45)),f=p(48,22,u),m=p(114,94,u),g=p(44,34,u);if(l>.56){let e=h((l-.56)/.25);f=p(f,64,e*.65),m=p(m,90,e*.65),g=p(g,56,e*.65)}if(s>.08&&(f=p(f,p(194,224,c),s),m=p(m,p(158,190,c),s),g=p(g,p(104,134,c),s)),o>.55){let e=h((o-.55)/.28);f=p(f,132,e),m=p(m,122,e),g=p(g,110,e)}if(o>.77||e.mountainBoost>.7&&t>.6){let e=h((o-.73)/.22);f=p(f,242,e),m=p(m,246,e),g=p(g,252,e)}if(E=f,D=m,k=g,A=Math.round(p(132,255,o)),M=216,j&&e.cityDensity>.1&&l<.74){let t=_(y*24,b*24,x*24,83,2),r=n<.22?.13:0,i=t*e.cityDensity+r;if(i>.52){let e=h((i-.52)/.25);j.data[w]=Math.round(255*e),j.data[w+1]=Math.round(196*e),j.data[w+2]=Math.round(92*e),j.data[w+3]=255}}}else{let e=h(t*1.48),n=g(y*5.2,b*5.2,x*5.2,53);E=p(4,24,e)+n*4,D=p(24,126,e)+n*9,k=p(74,192,e)+n*14,A=80,M=36}if(j&&j.data[w+3]===0&&(j.data[w]=0,j.data[w+1]=0,j.data[w+2]=0,j.data[w+3]=255),P){let e=_(y*2.8,b*2.8,x*2.8,97,2)*.9,t=Math.sin(b*7.5+e*2.4)*.24,n=m(h((_((y+e)*4.8,(b+t)*5.6,(x+e)*4.8,103,3)-.49)/.26));P.data[w]=250,P.data[w+1]=252,P.data[w+2]=255,P.data[w+3]=Math.round(n*212)}}else if(e===`mars`&&F){let e=_(y*2.7,b*2.7,x*2.7,131,3),t=g(y*11.5,b*11.5,x*11.5,139),n=F.heightBuf[C],r=Math.abs(b-.04)+Math.abs(Math.atan2(x,y)-.8)*.22,i=r<.14?(1-r/.14)*.38:0,a=Math.hypot(y-.58,b-.31,x+.74),o=a<.16?(1-a/.16)*.34:0,s=m(h((l-.83+(e-.5)*.09)/.08)),c=h((e-.34)*2.25);E=p(112,214,c)-i*52+t*18,D=p(52,108,c)-i*26+t*10,k=p(34,62,c)+t*5,E=p(E,240,s),D=p(D,242,s),k=p(k,246,s);let u=h(.5+e*.28+n*.65-i+o);A=Math.round(u*255),M=Math.round(p(202,246,t))}else if(e===`jupiter`){let e=_(y*3.8,b*6.8,x*3.8,173,3),t=_(y*10+e*.85,b*15,x*10+e*.85,181,2),n=b*15+(e-.5)*2.1+(t-.5)*.85,i=Math.sin(n*Math.PI),a=Math.cos(n*Math.PI*2.2+t*1.4),o=h(.5+.42*i+.12*a);E=p(164,240,o)+(t-.5)*32,D=p(108,216,o)+(t-.5)*26,k=p(70,178,o)+(t-.5)*20;let s=m(h((l-.76)/.24));E=p(E,128,s*.55),D=p(D,118,s*.55),k=p(k,106,s*.55);let c=(r+.38)/.135,u=f-2.3;u>Math.PI&&(u-=Math.PI*2),u<-Math.PI&&(u+=Math.PI*2);let d=u/.3,g=Math.hypot(c,d);if(g<1.18){let t=m(h(1-g/1.18)),n=.5+.5*Math.sin(g*11+e*3.5);E=p(E,p(194,230,n),t*.92),D=p(D,p(72,118,n),t*.92),k=p(k,p(44,74,n),t*.92)}A=Math.round(h(o*.65+t*.35)*255)}else if(e===`saturn`){let e=_(y*3.4,b*9,x*3.4,211,2),t=.5+.5*Math.sin((b*16.5+(e-.5)*.9)*Math.PI),n=.5+.5*Math.cos((b*34+e)*Math.PI),r=h(t*.72+n*.28),i=m(h((l-.74)/.26));E=p(186,238,r)-i*42,D=p(158,212,r)-i*28,k=p(108,162,r)-i*10}else if(e===`uranus`){let e=g(y*2.5,b*6.5,x*2.5,241),t=.5+.5*Math.sin(b*8+e*.8),n=m(h((l-.7)/.3));E=p(110,162,t)+n*18,D=p(206,238,t)+n*12,k=p(220,246,t)+n*8}else if(e===`neptune`){let e=_(y*3.8,b*8,x*3.8,269,3),t=.5+.5*Math.sin(b*11.5+e*2.2);E=p(30,68,t),D=p(70,138,t),k=p(194,248,t);let n=(r+.35)/.14,i=f-1.4;i>Math.PI&&(i-=Math.PI*2),i<-Math.PI&&(i+=Math.PI*2);let a=Math.hypot(n,i/.26);if(a<1){let e=m(1-a)*.55;E=p(E,18,e),D=p(D,38,e),k=p(k,126,e)}let o=_(y*6.5,b*24,x*6.5,277,2);if(o>.67&&l<.66){let e=h((o-.67)/.17)*.72;E=p(E,230,e),D=p(D,242,e),k=p(k,255,e)}}else if(e===`pluto`&&F){let e=_(y*3.6,b*3.6,x*3.6,311,3),t=F.heightBuf[C];E=p(124,206,e),D=p(96,184,e),k=p(84,168,e);let n=f-1.7;n>Math.PI&&(n-=Math.PI*2),n<-Math.PI&&(n+=Math.PI*2);let i=n/.58,a=(r-.08)/.42,o=Math.sqrt(i*i+(a-Math.sqrt(Math.abs(i))*.45)**2);if(o<.72){let e=m(h(1-o/.72));E=p(E,238,e*.9),D=p(D,232,e*.9),k=p(k,224,e*.9)}A=Math.round(h(.5+e*.35+t*.55)*255)}S[w]=Math.max(0,Math.min(255,Math.round(E))),S[w+1]=Math.max(0,Math.min(255,Math.round(D))),S[w+2]=Math.max(0,Math.min(255,Math.round(k))),S[w+3]=255,T&&(T.data[w]=A,T.data[w+1]=A,T.data[w+2]=A,T.data[w+3]=255),O&&(O.data[w]=M,O.data[w+1]=M,O.data[w+2]=M,O.data[w+3]=255)}}l.putImageData(f,0,0);let I={map:x(c,!0,t)};return C&&w&&T&&(w.putImageData(T,0,0),I.bumpMap=x(C,!1,t)),E&&D&&O&&(D.putImageData(O,0,0),I.roughnessMap=x(E,!1,t)),k&&A&&j&&(A.putImageData(j,0,0),I.nightMap=x(k,!0,t)),M&&N&&P&&(N.putImageData(P,0,0),I.cloudMap=x(M,!0,t)),I}function C(e){let t=document.createElement(`canvas`);t.width=384,t.height=192;let n=t.getContext(`2d`),r=n.createImageData(384,192),i=document.createElement(`canvas`);i.width=384,i.height=192;let a=i.getContext(`2d`),o=a.createImageData(384,192),s=b(y(52,521,.038,.24,5),384,192);for(let e=0;e<192;e++){let t=(.5-e/191)*Math.PI,n=Math.cos(t),i=Math.sin(t);for(let t=0;t<384;t++){let a=t/384*Math.PI*2,c=Math.cos(a)*n,l=i,u=Math.sin(a)*n,d=e*384+t,f=_(c*2.1,l*2.1,u*2.1,523,3),v=g(c*14,l*14,u*14,541),y=s.heightBuf[d],b=s.ejectaBuf[d],x=m(h((f-.36)/.28)),S=p(64,184,x)*(.85+v*.28),C=h(x*.45+v*.25+y*.65+.25),w=Math.max(42,Math.min(242,Math.round(S+y*62+b*68))),T=d*4;r.data[T]=w,r.data[T+1]=w,r.data[T+2]=Math.min(255,Math.round(w*1.02)),r.data[T+3]=255;let E=Math.round(h(C+b*.15)*255);o.data[T]=E,o.data[T+1]=E,o.data[T+2]=E,o.data[T+3]=255}}return n.putImageData(r,0,0),a.putImageData(o,0,0),{map:x(t,!0,e),bumpMap:x(i,!1,e)}}function w(t,n){let a=document.createElement(`canvas`);a.width=768,a.height=4;let o=a.getContext(`2d`),s=o.createImageData(768,4);for(let e=0;e<768;e++){let n=e/767,r=224,i=210,a=184,o=0;if(t===`saturn`){let e=(.8+.2*Math.sin(n*260)*Math.cos(n*93))*(.9+.1*Math.sin(n*520));if(n<.21)o=m(n/.08)*.28*e,r=166,i=156,a=142;else if(n<.56){let t=m(h((n-.21)/.03))*m(h((.56-n)/.015));o=p(.72,.98,e)*t,r=p(218,248,e),i=p(206,236,e),a=p(182,214,e)}else if(n<.625)o=.025;else if(n<.91){let t=Math.abs(n-.84)<.011?.06:1,s=Math.abs(n-.895)<.005?.15:1,c=m(h((n-.625)/.018))*m(h((.91-n)/.025));o=.72*e*c*t*s,r=216,i=204,a=182}else n>.942&&n<.968&&(o=.42,r=228,i=218,a=198)}else if(t===`uranus`){let e=Math.exp(-(((n-.35)/.04)**2)),t=Math.exp(-(((n-.62)/.035)**2)),s=Math.exp(-(((n-.86)/.045)**2));o=h(e*.22+t*.26+s*.44)*.72,r=164,i=226,a=240}else if(t===`jupiter`)o=Math.sin(n*Math.PI)*.12,r=198,i=156,a=112;else if(t===`neptune`){let e=Math.exp(-(((n-.44)/.05)**2)),t=Math.exp(-(((n-.78)/.04)**2));o=(e*.18+t*.24)*.8,r=126,i=172,a=240}for(let t=0;t<4;t++){let n=(t*768+e)*4;s.data[n]=Math.round(r),s.data[n+1]=Math.round(i),s.data[n+2]=Math.round(a),s.data[n+3]=Math.round(h(o)*255)}}o.putImageData(s,0,0);let c=new i(a);return c.wrapS=r,c.wrapT=r,c.colorSpace=e,c.anisotropy=Math.max(1,n),c.needsUpdate=!0,c}function T(e){let t=document.createElement(`canvas`);t.width=512,t.height=256;let n=t.getContext(`2d`),r=n.createImageData(512,256);for(let e=0;e<256;e++){let t=(.5-e/255)*Math.PI,n=Math.cos(t),i=Math.sin(t);for(let t=0;t<512;t++){let a=t/512*Math.PI*2,o=Math.cos(a)*n,s=i,c=Math.sin(a)*n,l=s*.62+o*.52-c*.58,u=Math.exp(-((l/.34)**2)),d=Math.exp(-((l/.72)**2)),f=_(o*3.8,s*3.8,c*3.8,701,3),p=_(o*9,s*9,c*9,709,2),g=h(1-Math.abs(l)*3.2)*f,v=m(h((p-.44)/.28)),y=d*h(f*1.15-v*.48),b=u*g*h(1.1-v*.72),x=2+y*18+b*68,S=3+y*30+b*48,C=6+y*58+b*26,w=(e*512+t)*4;r.data[w]=Math.min(255,Math.round(x)),r.data[w+1]=Math.min(255,Math.round(S)),r.data[w+2]=Math.min(255,Math.round(C)),r.data[w+3]=255}}n.putImageData(r,0,0);let i=1024,a=document.createElement(`canvas`);a.width=i,a.height=512;let o=a.getContext(`2d`);o.imageSmoothingEnabled=!0,o.drawImage(t,0,0,i,512);for(let e=0;e<2400;e++){let t=Math.floor(f(e,11,23,881)*i),n=Math.floor(f(e,19,31,883)*512),r=.25+f(e,29,43,887)**2.2*.75,a=f(e,37,53,893);o.fillStyle=`rgba(${Math.round((a>.65?255:a<.3?190:235)*r)},${Math.round((a>.65?228:a<.3?216:240)*r)},${Math.round((a>.65?185:255)*r)},${(.45+r*.55).toFixed(2)})`;let s=r>.85?1.5:1;o.fillRect(t,n,s,s)}return x(a,!0,e)}function E(){let t=document.createElement(`canvas`);t.width=48,t.height=48;let n=t.getContext(`2d`),r=n.createRadialGradient(24,24,0,24,24,24);r.addColorStop(0,`rgba(255,255,255,1)`),r.addColorStop(.22,`rgba(255,255,255,0.88)`),r.addColorStop(.52,`rgba(210,228,255,0.22)`),r.addColorStop(1,`rgba(255,255,255,0)`),n.fillStyle=r,n.fillRect(0,0,48,48);let a=new i(t);return a.colorSpace=e,a.needsUpdate=!0,a}function D(){let t=document.createElement(`canvas`);t.width=64,t.height=64;let n=t.getContext(`2d`),r=n.createRadialGradient(32,32,0,32,32,19.2);r.addColorStop(0,`rgba(255,255,255,1)`),r.addColorStop(.18,`rgba(255,252,240,0.85)`),r.addColorStop(.48,`rgba(195,220,255,0.18)`),r.addColorStop(1,`rgba(255,255,255,0)`),n.fillStyle=r,n.fillRect(0,0,64,64);let a=e=>{let t=e?n.createLinearGradient(0,32,64,32):n.createLinearGradient(32,0,32,64);t.addColorStop(0,`rgba(255,255,255,0)`),t.addColorStop(.35,`rgba(235,244,255,0.22)`),t.addColorStop(.5,`rgba(255,255,255,0.75)`),t.addColorStop(.65,`rgba(235,244,255,0.22)`),t.addColorStop(1,`rgba(255,255,255,0)`),n.fillStyle=t,e?n.fillRect(0,31,64,2):n.fillRect(31,0,2,64)};a(!0),a(!1);let o=new i(t);return o.colorSpace=e,o.needsUpdate=!0,o}function O(t=!0){let n=document.createElement(`canvas`);n.width=256,n.height=256;let r=n.getContext(`2d`),a=r.createRadialGradient(128,128,0,128,128,128);t?(a.addColorStop(0,`rgba(255, 252, 232, 0.98)`),a.addColorStop(.24,`rgba(255, 214, 110, 0.82)`),a.addColorStop(.42,`rgba(255, 138, 30, 0.44)`),a.addColorStop(.68,`rgba(234, 82, 12, 0.14)`),a.addColorStop(1,`rgba(180, 45, 5, 0)`)):(a.addColorStop(0,`rgba(255, 224, 145, 0.62)`),a.addColorStop(.3,`rgba(251, 146, 40, 0.28)`),a.addColorStop(.62,`rgba(217, 78, 12, 0.08)`),a.addColorStop(1,`rgba(120, 30, 5, 0)`)),r.fillStyle=a,r.fillRect(0,0,256,256),r.save(),r.translate(128,128);let o=t?32:18;for(let e=0;e<o;e++){let n=e/o*Math.PI*2+f(e,7,19,991)*.18,i=128*(t?.58+f(e,3,29,997)*.36:.72+f(e,5,31,997)*.24),a=t?.035:.055;r.rotate(n);let s=r.createLinearGradient(0,0,i,0);s.addColorStop(.18,`rgba(255, 220, 140, 0.14)`),s.addColorStop(.55,`rgba(255, 148, 42, 0.06)`),s.addColorStop(1,`rgba(255, 110, 15, 0)`),r.fillStyle=s,r.beginPath(),r.moveTo(0,0),r.lineTo(i,-i*a),r.lineTo(i,i*a),r.closePath(),r.fill(),r.rotate(-n)}r.restore();let s=new i(n);return s.colorSpace=e,s.needsUpdate=!0,s}function k(){return new n({uniforms:{uTime:{value:0}},vertexShader:`
      varying vec3 vNormalPos;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;

      void main() {
        vNormalPos = normalize(position);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,fragmentShader:`
      uniform float uTime;
      varying vec3 vNormalPos;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
              mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
              mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }

      float fbmFast(vec3 p) {
        float v = 0.0;
        float a = 0.55;
        for (int i = 0; i < 3; i++) {
          v += a * noise(p);
          p = p * 2.15 + vec3(1.7, 9.2, 4.3);
          a *= 0.48;
        }
        return v;
      }

      void main() {
        vec3 drift = vec3(uTime * 0.035, -uTime * 0.022, uTime * 0.028);
        float gran = fbmFast(vNormalPos * 5.6 + drift);
        float fineCells = noise(vNormalPos * 18.0 - drift * 1.8);
        float ridges = 1.0 - abs(noise(vNormalPos * 11.5 + gran * 2.2) * 2.0 - 1.0);
        float plasma = clamp(gran * 0.52 + fineCells * 0.28 + ridges * ridges * 0.30, 0.0, 1.0);

        float spotField = noise(vNormalPos * 4.8 + drift * 0.3);
        float sunspot = smoothstep(0.20, 0.11, spotField);

        vec3 crimsonEdge = vec3(0.88, 0.22, 0.02);
        vec3 moltenOrange = vec3(1.00, 0.48, 0.06);
        vec3 solarGold = vec3(1.00, 0.80, 0.24);
        vec3 whiteHot = vec3(1.00, 0.98, 0.86);

        vec3 col = mix(crimsonEdge, moltenOrange, smoothstep(0.14, 0.48, plasma));
        col = mix(col, solarGold, smoothstep(0.45, 0.78, plasma));
        col = mix(col, whiteHot, smoothstep(0.76, 0.98, plasma));
        col = mix(col, vec3(0.32, 0.08, 0.01), sunspot * 0.72);

        float ndotv = clamp(dot(normalize(vViewNormal), normalize(vViewDir)), 0.0, 1.0);
        float limb = pow(ndotv, 0.46);
        float rimChromosphere = pow(1.0 - ndotv, 3.2);
        col *= mix(0.68, 1.32, limb);
        col += vec3(1.0, 0.46, 0.08) * rimChromosphere * 0.55;

        gl_FragColor = vec4(col, 1.0);
      }
    `})}function A(){return new n({uniforms:{uColor:{value:new a(`#FF8A1E`)}},vertexShader:`
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,fragmentShader:`
      uniform vec3 uColor;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        float rim = clamp(dot(-normalize(vNormalView), normalize(vViewDir)), 0.0, 1.0);
        float glow = pow(1.0 - rim, 2.2) * 0.95;
        gl_FragColor = vec4(uColor, glow);
      }
    `,side:1,transparent:!0,blending:2,depthWrite:!1})}function j(e,t=.55){return new n({uniforms:{uColor:{value:new a(e)},uIntensity:{value:t}},vertexShader:`
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);

        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,fragmentShader:`
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;

      void main() {
        float fresnel = pow(clamp(0.72 - dot(-normalize(vViewNormal), normalize(vViewDir)), 0.0, 1.0), 3.0);
        vec3 sunDir = normalize(-vWorldPos);
        float dayBias = clamp(dot(normalize(vWorldNormal), sunDir) * 0.78 + 0.34, 0.05, 1.0);
        float alpha = fresnel * uIntensity * dayBias;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,side:1,transparent:!0,blending:2,depthWrite:!1})}function M(e){e.onBeforeCompile=e=>{e.vertexShader=e.vertexShader.replace(`#include <common>`,`#include <common>
        varying vec3 vPlanetWorldPos;
        varying vec3 vPlanetWorldNormal;`).replace(`#include <worldpos_vertex>`,`#include <worldpos_vertex>
        vPlanetWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vPlanetWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`),e.fragmentShader=e.fragmentShader.replace(`#include <common>`,`#include <common>
        varying vec3 vPlanetWorldPos;
        varying vec3 vPlanetWorldNormal;`).replace(`#include <emissivemap_fragment>`,`#include <emissivemap_fragment>
        vec3 toSun = normalize(-vPlanetWorldPos);
        float sunLightDot = dot(normalize(vPlanetWorldNormal), toSun);
        float nightMask = smoothstep(0.14, -0.22, sunLightDot);
        totalEmissiveRadiance *= nightMask;`)},e.customProgramCacheKey=()=>`earth-day-night-city-lights-v1`}export{C as a,E as c,k as d,T as i,A as l,j as n,S as o,D as r,w as s,M as t,O as u};