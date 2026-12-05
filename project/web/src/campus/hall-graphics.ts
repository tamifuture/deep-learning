import * as THREE from 'three'

type Print = 'plants' | 'waves' | 'notice' | 'floor' | 'fire'
const stocks = new Map<string, THREE.MeshStandardMaterial>()

// Original diagrams for the inferred teaching wing. Printed at room scale on
// matte paper with a physical frame; all words also remain legible at the wall.
export function mountPrint(group:THREE.Group, kind:Print, x:number,y:number,z:number, width:number,height:number, yaw:number, title='', imprint='卓越楼  ·  教学展示') {
  if (typeof document === 'undefined') return
  const key=kind+title+imprint
  let material=stocks.get(key)
  if (!material) {
    const c=document.createElement('canvas')
    c.width=kind==='floor'?320:896
    c.height=Math.round(c.width*height/width)
    const g=c.getContext('2d')!
    g.scale(c.width/600,c.width/600)
    const h=c.height*600/c.width
    function line(points:number[][],ink:string,weight:number) {
      g.beginPath()
      points.forEach(([px,py],i)=>i?g.lineTo(px,py):g.moveTo(px,py))
      g.lineWidth=weight;g.strokeStyle=ink;g.stroke()
    }
    function text(s:string,px:number,py:number,size:number,fill:string,bold=false) {
      g.fillStyle=fill;g.font=(bold?'600 ':'')+size+'px "Microsoft YaHei",sans-serif';g.fillText(s,px,py)
    }
    const ink='#233e3b', green='#467062', white='#f2efe3', ochre='#a45b38'
    g.fillStyle=kind==='floor'?ink:kind==='fire'?'#9b4234':white;g.fillRect(0,0,600,h)
    if (kind==='floor') {
      text('楼层  /  LEVEL',40,83,40,'#c3d1c5')
      text(title,30,h*.71,230,white,true)
      line([[40,h-113],[557,h-113]],'#a6c0a9',3)
      text('教学区   ·   楼梯',40,h-50,39,white)
    } else if(kind==='fire'){
      text('消火栓',126,h*.41,111,'#f5f0df',true)
      text('FIRE  HYDRANT',117,h*.60,43,'#f5f0df')
      line([[55,h*.75],[545,h*.75]],'#dfbfb4',3)
    } else if(kind==='notice'){
      g.fillStyle='#b5a68a';g.fillRect(0,0,600,h)
      g.fillStyle=ink;g.fillRect(0,0,600,52)
      text('教学公告',20,35,23,white,true);text('TEACHING  NOTICES',373,32,13,'#d6dbc6')
      for(let i=0;i<3;i++) {
        const xx=22+i*190, yy=74+(i%2)*8,hh=h-yy-21
        g.fillStyle='#988e78';g.fillRect(xx+2,yy+3,171,hh)
        g.fillStyle=['#fffdf1','#f0ecdd','#e4e9df'][i];g.fillRect(xx,yy,170,hh)
        text(['本周课表','教室使用须知','公共课程安排'][i],xx+11,yy+36,17,ink,true)
        line([[xx+11,yy+47],[xx+158,yy+47]],green,2)
        if(i===0){
          for(let a=0;a<=5;a++)line([[xx+12+a*28,yy+60],[xx+12+a*28,yy+hh-25]],'#9fa8a0',1)
          for(let a=0;a<7;a++)line([[xx+12,yy+60+a*(hh-85)/6],[xx+152,yy+60+a*(hh-85)/6]],'#9fa8a0',1)
        } else ['课前请检查教学设备','按课程安排使用教室','保持走廊安静整洁','离开时整理座位'].forEach((s,n)=>text(s,xx+11,yy+79+n*25,12,ink))
        g.fillStyle=ochre;g.beginPath();g.arc(xx+85,yy+6,3,0,2*Math.PI);g.fill()
      }
    } else {
      text('自然科学  /  教学图版',34,44,17,green,true)
      text(kind==='plants'?'草原禾本科植物':'波的叠加',32,111,52,ink,true)
      text(kind==='plants'?'GRASSES OF THE STEPPE':'SUPERPOSITION OF WAVES',36,144,18,green)
      line([[35,165],[563,165]],green,2)
      if (kind==='plants') {
        for(let i=0;i<7;i++){
          const bx=105+(i%3)*55, by=h-61, ex=98+i*58, ey=193+(i%3)*25
          line([[bx,by],[(bx+ex)*.5+8,(by+ey)*.5],[ex,ey]],green,2.4)
          for(let k=0;k<7;k++) {
            const t=k/19, cx=ex+(bx-ex)*t,cy=ey+(by-ey)*t
            for(const side of [-1,1]) {
              g.beginPath();g.moveTo(cx,cy+5);g.quadraticCurveTo(cx+side*17,cy-4,cx+side*22,cy-24)
              g.quadraticCurveTo(cx+side*7,cy-15,cx,cy+5);g.fillStyle=k%3?'#64784e':'#806f45';g.fill()
            }
          }
          const mx=(bx+ex)*.5,my=(by+ey)*.5
          line([[mx,my],[mx+24,my-30],[mx+58,my-47]],green,2)
        }
      } else {
        for(let j=0;j<3;j++){
          const mid=199+(j+.5)*(h-233)/3
          line([[42,mid],[558,mid]],'#b5b6a9',1)
          const points:number[][]=[]
          for(let px=0;px<=508;px+=2) {
            const t=px*.032
            const amplitude=j===0?Math.sin(t):j===1?Math.sin(t*1.55):.62*(Math.sin(t)+Math.sin(t*1.55))
            points.push([48+px,mid-amplitude*(h-233)/9])
          }
          line(points,j===2?ochre:green,3)
        }
      }
      line([[35,h-36],[565,h-36]],'#9eaa99',1)
      text(imprint,35,h-14,12,ink)
    }
    const texture=new THREE.CanvasTexture(c)
    texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4
    material=new THREE.MeshStandardMaterial({map:texture,roughness:.86,emissive:0xffffff,emissiveMap:texture,emissiveIntensity:.18})
    stocks.set(key,material)
  }
  const panel=new THREE.Mesh(new THREE.PlaneGeometry(width,height),material)
  panel.position.set(x,y,z);panel.rotation.y=yaw
  group.add(panel)
}
