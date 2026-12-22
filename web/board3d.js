import * as T from './lib/three.js'
import { animal, group, box, ball, drum, ring, bake, ivory, red, navy, gold, TAU } from './miniatures.js'
import { STEP, ROAD, atTile, buildIsland, estateModel } from './island.js'
import { colors } from './ui.js'
import { play } from './audio.js'

const half=Math.PI/2
const reduce=matchMedia('(prefers-reduced-motion:reduce)')
const clamp=T.MathUtils.clamp
const deltaAngle=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a))
const markerColor = 0xffc721

// Faces look towards +Z, -X, -Y, +Y, +X and -Z before the roll.
const turns=[[0,0],[0,-half],[half,0],[-half,0],[0,half],[0,Math.PI]]
function die() {
  const model=group()
  box(model,ivory,0,0,0,1,1,1,true)
  const sides=[[5],[1,9],[1,5,9],[1,3,7,9],[1,3,5,7,9],[1,3,4,6,7,9]]
  sides.forEach((pips,i)=>{
    const surface=group(model)
    surface.rotation.set(...turns[i],0)
    for (const n of pips) {
      ball(surface,i===0 || i===3?red:navy,((n-1)%3-1)*.274,(1-Math.floor((n-1)/3))*.274,.5,i?.184:.354,i?.184:.354,.049)
    }
  })
  const mesh=bake(model)
  mesh.castShadow=false
  mesh.visible=false
  return mesh
}

function indicator() {
  const g=group()
  drum(g,markerColor,0,0,0,.032,.34,6.6,4)
  drum(g,0xfff5b5,0,.174,0,.211,.05,.8,4)
  return bake(g)
}

function cameraControls(container, view) {
  const canvas=view.renderer.domElement
  container.prepend(canvas)
  view.labelLayer=container
  view.buttons=Array.from(container.querySelectorAll('.tile'))
  const bar=container.querySelector('.lens')
  const action=bar.querySelector('.swap-view')
  const update=()=>{
    container.classList.toggle('wide',view.wide)
    action.textContent=view.wide?'跟随':'全景'
  }
  bar.addEventListener('click',evt=>{
    const dir=evt.target.closest('button')?.dataset.camera
    if (!dir) return
    if (dir==='toggle'){
      view.wide=!view.wide
      view.offset=0
      view.zoom=1
      update()
    } else if (dir==='reset') {
      view.zoom=1
      view.offset=0
      view.wide=false
      update()
    } else view.offset+=Number(dir)*STEP*2
  })
  update()
}

function gestures(view) {
  const canvas=view.renderer.domElement
  const activePointers=new Map()
  let drag, distance
  canvas.addEventListener('pointerdown',e=>{
    canvas.setPointerCapture(e.pointerId)
    activePointers.set(e.pointerId,e)
    if(activePointers.size===1) drag={x:e.clientX,y:e.clientY,offset:view.offset,click:true}
    else {
      drag.click=false
      const [a,b]=activePointers.values()
      distance=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)
    }
  })
  canvas.addEventListener('pointermove',e=>{
    if(!drag || !activePointers.has(e.pointerId))return
    activePointers.set(e.pointerId,e)
    if(activePointers.size===2) {
      const [a,b]=activePointers.values()
      const span=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)
      if(distance>1) view.zoom=clamp(view.zoom*span/distance,.7,2)
      distance=span
    } else if(activePointers.size===1 && !distance){
      const dx=e.clientX-drag.x
      if (Math.hypot(dx,e.clientY-drag.y)>5) drag.click=false
      if (!drag.click) view.offset=drag.offset-dx*4.3/view.width
    }
  })
  function release(e){
    if (drag?.click && e.type==='pointerup') {
      const ray=new T.Raycaster()
      const r=canvas.getBoundingClientRect()
      const pointer=new T.Vector2(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height)
      ray.setFromCamera(pointer,view.camera)
      const {origin, direction}=ray.ray
      const point=ray.ray.at((.22-origin.y)/direction.y,new T.Vector3())
      if(point.length()>=5 && point.length()<=8.8){
        const id=(Math.round(-Math.atan2(point.x,point.z)/STEP)+28)%28
        view.buttons[id].click()
      }
    }
    activePointers.delete(e.pointerId)
    if(!activePointers.size){drag=null;distance=0}
  }
  canvas.addEventListener('pointerup',release)
  canvas.addEventListener('pointercancel',release)
  canvas.addEventListener('wheel',e=>{
    e.preventDefault()
    view.zoom=clamp(view.zoom*Math.exp(-e.deltaY*.0013),.7,2)
  },{passive:false})
}

class IslandView {
  scene=new T.Scene()
  camera=new T.OrthographicCamera(-8,8,5,-5,.1,120)
  lots=[]
  pawns=new Map()
  offset=0
  wide=false
  zoom=1
  overview=0
  constructor(state) {
    const canvas=document.createElement('canvas')
    const context=canvas.getContext('webgl2',{alpha:false,antialias:true,powerPreference:'high-performance'})
    if(!context)throw Error('WebGL 2 unavailable')
    this.renderer=new T.WebGLRenderer({canvas,context,antialias:true})
    this.renderer.shadowMap.enabled=true
    this.renderer.shadowMap.type=T.PCFSoftShadowMap
    this.renderer.shadowMap.autoUpdate=false
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,1.65))
    this.scene.background=new T.Color(0x5ed7f4)
    const sun=new T.DirectionalLight(0xffefd7,2.33)
    sun.position.set(-7,14,6)
    sun.castShadow=true
    const size=innerWidth<660?1024:2048
    sun.shadow.mapSize.set(size,size)
    Object.assign(sun.shadow.camera,{left:-11,right:11,top:11,bottom:-11,near:.1,far:43})
    sun.shadow.normalBias=.026
    sun.shadow.bias=-.00024
    sun.shadow.radius=3
    this.scene.add(new T.HemisphereLight(0xfffbef,0xbdd8ff,1.69),sun)
    const fill=new T.DirectionalLight(0xfffce9,.55)
    fill.position.set(4,3,-4)
    this.scene.add(fill)
    this.waterAndRides=buildIsland(this.scene,state)
    this.pointer=indicator()
    this.dice=[die(),die()]
    this.scene.add(this.pointer,...this.dice)
    this.camera.position.set(0,20,20)
    this.viewCenter=new T.Vector3()
    this.yaw=0
    this.previous=0
    this.highlight=group()
    this.halo=group()
    ring(this.highlight,gold,0,0,0,.64,.069).rotation.x=half
    ring(this.halo,0x62e9ff,0,0,0,.63,.054).rotation.x=half
    this.highlight=bake(this.highlight)
    this.halo=bake(this.halo)
    this.scene.add(this.highlight,this.halo)
    gestures(this)
    canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();this.fallback()},{once:true})
  }

  update(node,state,old) {
    this.state=state
    this.active=state.players.find(p=>p.id===state.activeId)
    node.closest('.match').classList.add('world')
    cameraControls(node,this)
    for(const t of state.board) {
      if(t.type!=='land' && !t.barrierTeam && !this.lots[t.id])continue
      const key=[t.ownerId,t.level,t.building,t.barrierTeam].join('-')
      const last=this.lots[t.id]
      if(last?.key===key)continue
      if(last){
        this.scene.remove(last.mesh)
        last.mesh.geometry.dispose()
      }
      const owner=state.players.find(q=>q.id===t.ownerId)
      const mesh=estateModel(t,colors[owner?.team-1])
      mesh.rotation.y=-t.id*STEP
      mesh.position.copy(atTile(t.id,5.98,.038))
      this.scene.add(mesh)
      this.lots[t.id]={key,mesh,raised:last && !reduce.matches?performance.now():null}
    }
    for(const p of state.players) {
      if(!this.pawns.has(p.id)) {
        const piece=animal(p.avatar,colors[p.team-1])
        this.pawns.set(p.id,piece)
        this.scene.add(piece.root)
      }
      this.pawns.get(p.id).root.visible=!p.out
    }
    const move=state.lastMove
    if(move && old && move.turn!==old.lastMove?.turn && move.turn===state.turn && !reduce.matches) {
      this.motion={...move,start:performance.now(),interval:Math.min(175,1200/move.steps),step:0,faces:state.diceFaces}
      play('roll')
    }
    if(this.motion)node.parentElement.classList.add('moving')
    const before=old?.players.find(p=>p.id===this.active.id)
    if(before && before.money!==this.active.money && !reduce.matches){
      this.change={start:performance.now(),delta:this.active.money-before.money}
    }
    this.renderer.shadowMap.needsUpdate=true
    if(!this.previous) {
      this.render(performance.now(),true)
      this.request=requestAnimationFrame(this.loop)
    } else this.render(performance.now())
  }

  aim(focus,dt,snap) {
    const w=this.width,h=this.height,portrait=h>w
    const smoothing=reduce.matches||snap?1:1-Math.exp(-dt/196)
    this.overview+=((this.wide?1:0)-this.overview)*smoothing
    const mix=this.overview
    const direction=-focus*STEP
    const wanted=(this.wide?0:direction+.48)+this.offset
    this.yaw+=deltaAngle(this.yaw,wanted)*smoothing
    const axis=atTile(focus,portrait?6.86:5.95,portrait?.88:.56).multiplyScalar(1-mix)
    this.viewCenter.lerp(axis,smoothing)
    const targetSize=portrait?Math.max(10,7*h/w):Math.max(10.1,14.1*h/w)
    const wideSize=Math.max(h<550?24.8:22.6,21*h/w)
    const height=(targetSize*(1-mix)+wideSize*mix)/this.zoom
    const pitch=(.624+mix*.43)
    const c=this.camera
    const shift=portrait?-.014:innerHeight<550?-.015:-.028-mix*.019
    c.top=height*(.5+shift)
    c.bottom=c.top-height
    c.right=height*w/h*.5
    c.left=-c.right
    c.updateProjectionMatrix()
    const d=Math.cos(pitch)*32
    c.position.set(Math.sin(this.yaw)*d,Math.sin(pitch)*32,Math.cos(this.yaw)*d).add(this.viewCenter)
    c.lookAt(this.viewCenter)
    c.updateMatrixWorld()
    this.span=height
  }

  moveAvatar(now) {
    const m=this.motion
    if(!m)return
    const ms=now-m.start
    const stride=clamp((ms-780)/m.interval,0,m.steps)
    if(Math.floor(stride)>m.step){
      m.step=Math.floor(stride)
      play('step')
    }
    if(stride>=m.steps){
      this.motion=null
      this.labelLayer.parentElement.classList.remove('moving')
      return
    }
    return {id:m.playerId,pos:m.from+stride,jump:.35*Math.sin(Math.PI*(stride%1))}
  }

  roll(now) {
    const m=this.motion
    this.dice.forEach((mesh,i)=>{
      mesh.visible=!!m && i<m.faces.length && now<m.start+915
      if(!mesh.visible)return
      const k=clamp((now-m.start)/560,0,1), q=(1-k)**2
      const [x,y]=turns[m.faces[i]-1]
      const orbit=(i-(m.faces.length-1)*.5)*.152
      const scale=this.span*Math.min(1,this.width/this.height)
      mesh.position.set(orbit*scale,(.137+Math.abs(Math.sin(k*6.28))*.091*q)*scale,13)
          .applyQuaternion(this.camera.quaternion).add(this.viewCenter)
      mesh.rotation.set(-x+q*TAU*2+.14,-y+q*TAU+.14,.08+q*TAU)
      mesh.quaternion.premultiply(this.camera.quaternion)
      mesh.scale.setScalar(.115*scale*Math.min(1,(915-now+m.start)/140))
    })
  }

  place(time,move) {
    const alive=this.state.players.filter(p=>!p.out)
    for(const p of alive) {
      const {root,torso,feet}=this.pawns.get(p.id)
      const walking=move?.id===p.id
      const id=walking?move.pos:p.pos
      const group=walking?[p]:alive.filter(other=>other.pos===p.pos && other.id!==move?.id)
      const index=group.indexOf(p)
      const active=p===this.active
      const lines=group.length>3?2:1
      const row=Math.floor(index/3)
      const columns=Math.min(3,group.length-row*3)
      const spread=group.length===1?1:group.length===2?.83:lines===2?.56:.71
      const a=id-(index%3-(columns-1)*.5)*spread*.56
      const pos=atTile(a,ROAD+(row-(lines-1)*.5)*.623,.245)
      const bounce=walking?move.jump:0
      root.position.copy(pos)
      root.scale.setScalar(spread*(active?1.19:1))
      root.rotation.y=-id*STEP+(walking && bounce>0?-.97:.07)
      torso.position.y=.019*Math.sin(time*3+p.avatar)+bounce
      torso.rotation.z=.035*Math.cos(time*2+p.avatar)
      feet.forEach((f,j)=>f.position.y=bounce*(j===0?.6:1.05))
      if(active){
        this.pointer.position.copy(pos)
        this.pointer.position.y+=root.scale.y*(p.avatar===5?1.99:1.74)+.07*Math.sin(time*4)+bounce
        this.pointer.rotation.y=time*2.3
        this.highlight.position.copy(pos)
        this.highlight.position.y=.265
        this.highlight.scale.setScalar(spread)
        this.halo.visible=p.shield
        this.halo.position.copy(pos)
        this.halo.position.y+=.34+.15*Math.sin(time*3)
        this.halo.scale.setScalar(spread)
      }
    }
  }

  labels(focus) {
    const dist=this.overview>.66?8.98:8.72
    const wide=this.labelLayer.classList.contains('wide')
    for(const [i,el] of this.buttons.entries()){
      const pos=atTile(i,dist,.315).project(this.camera)
      const fromEye=Math.cos(i*STEP+this.yaw)
      const visible=Math.abs(pos.x)<1-(wide?25:68)/this.width && Math.abs(pos.y)<.94 &&
        (wide || fromEye>.31 || Math.abs(deltaAngle(i*STEP,focus*STEP))<.42)
      if(el.hidden===visible)el.hidden=!visible
      if(!visible)continue
      el.style.left=(pos.x+1)*50+'%'
      el.style.top=(1-pos.y)*50+'%'
      el.classList.toggle('lit',Math.round(focus)%28===i)
    }
  }

  profit(now) {
    if(!this.change || this.motion)return
    const info=this.change
    if(!info.node){
      const el=document.createElement('div')
      el.className='income'+(info.delta<0?' cost':'')
      el.textContent=(info.delta>0?'+':'')+info.delta.toLocaleString('en-US')
      this.labelLayer.append(el)
      info.node=el
      info.start=now
    }
    const t=(now-info.start)/1320
    if(t>=1){info.node.remove();this.change=null;return}
    const point=atTile(this.active.pos,ROAD,2.35+t*.95).project(this.camera)
    info.node.style.left=(point.x+1)*50+'%'
    info.node.style.top=(1-point.y)*50+'%'
    info.node.style.opacity=clamp(4*(1-t),0,1)
  }

  render(now,first=false) {
    const dt=now-this.previous
    this.previous=now
    const time=reduce.matches?0:now/1000
    const w=this.labelLayer.clientWidth, h=this.labelLayer.clientHeight
    if(w<1||h<1)return
    if(this.width!==w||this.height!==h) {
      this.width=w
      this.height=h
      this.renderer.setSize(w,h,false)
    }
    const move=this.moveAvatar(now)
    const focus=move?.pos??this.active.pos
    this.aim(focus,dt,first)
    for(const lot of this.lots) {
      if(!lot?.raised)continue
      const k=clamp((now-lot.raised)/410,0,1)
      lot.mesh.scale.y=k+.44*Math.sin(k*Math.PI)
      if(k>=1)lot.raised=null
      this.renderer.shadowMap.needsUpdate=true
    }
    this.place(time,move)
    this.roll(now)
    this.profit(now)
    this.labels(focus)
    for(const update of this.waterAndRides)update(time)
    if(move || now-(this.lastShadow??0)>600) {
      this.renderer.shadowMap.needsUpdate=true
      this.lastShadow=now
    }
    this.renderer.render(this.scene,this.camera)
  }
  loop=now=>{
    if(!this.labelLayer.isConnected)return
    if(now-this.previous>(this.motion?13:30))this.render(now)
    this.request=requestAnimationFrame(this.loop)
  }
  destroy() {
    cancelAnimationFrame(this.request)
    this.scene.traverse(mesh=>{
      mesh.geometry?.dispose()
      mesh.material?.dispose()
      mesh.shadow?.dispose()
    })
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  fallback(){
    this.labelLayer?.parentElement?.classList.remove('world','moving')
    this.buttons?.forEach(button=>{button.hidden=false;button.style.left=button.style.top=''})
    releaseIsland()
  }
}

let island
export function releaseIsland(){
  island?.destroy()
  island=null
}
export function showIsland(node,state,old) {
  try {
    island??=new IslandView(state)
    island.update(node,state,old)
    return true
  } catch(error) {
    console.warn('已切换为平面棋盘',error)
    island?.fallback()
    return false
  }
}
