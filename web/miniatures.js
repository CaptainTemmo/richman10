// Construct the island from reusable solids. Bake each rigid part into one
// vertex-coloured mesh so hundreds of little windows cost only one draw call.
import * as T from './lib/three.js'

export const TAU = Math.PI*2
export const cream = 0xfff3d5, ivory = 0xfffcf1, red = 0xf64b3e, gold = 0xffbf20
export const blue = 0x197ace, navy = 0x163451, glass = 0x41bced, walnut = 0xae6236
const solids = new Map()
const surface = new T.MeshLambertMaterial({vertexColors:true})
const primitive = (key, make) => {
  if (!solids.has(key)) solids.set(key, make())
  return solids.get(key)
}
export function group(parent, x=0, y=0, z=0, size=1) {
  const g=new T.Group()
  parent?.add(g)
  g.position.set(x,y,z)
  g.scale.setScalar(size)
  return g
}

function solid(g, shape, color, x,y,z, w,h,d) {
  const part=new T.Object3D()
  part.position.set(x,y,z)
  part.scale.set(w,h,d)
  part.userData = {shape, color:new T.Color(color)}
  g.add(part)
  return part
}

export function box(g,c,x,y,z,w,h,d,round=false) {
  const shape = round
    ? primitive('soft',()=>new T.RoundedBoxGeometry(1,1,1,1,.12))
    : primitive('box',()=>new T.BoxGeometry())
  return solid(g,shape,c,x,y,z,w,h,d)
}
export function ball(g,c,x,y,z,w,h=w,d=w,detail=10) {
  return solid(g,primitive('s'+detail,()=>new T.SphereGeometry(.5,detail,Math.max(5,detail*.7|0))),c,x,y,z,w,h,d)
}
export function drum(g,c,x,y,z,r,h,ratio=1,sides=12) {
  const shape=primitive('c'+ratio+'/'+sides,()=>new T.CylinderGeometry(ratio,1,1,sides))
  return solid(g,shape,c,x,y,z,r,h,r)
}
export function ring(g,c,x,y,z,r,thick=.07) {
  return solid(g,primitive('r'+thick,()=>new T.TorusGeometry(1,thick,6,32)),c,x,y,z,r,r,r)
}
export function bake(g) {
  g.updateMatrixWorld(true)
  let count=0
  const items=[]
  g.traverse(child=>{
    const {shape}=child.userData
    if(!shape) return
    items.push(child)
    count+=shape.index?.count ?? shape.attributes.position.count
  })
  const geo=new T.BufferGeometry()
  const pos=new Float32Array(count*3), normals=new Float32Array(count*3), colors=new Float32Array(count*3)
  const v=new T.Vector3(),normal=new T.Matrix3()
  let i=0
  for(const child of items) {
    const {shape,color}=child.userData
    const {position,normal:n}=shape.attributes
    const length=shape.index?.count ?? position.count
    normal.getNormalMatrix(child.matrixWorld)
    for(let j=0;j<length;j++) {
      const k=shape.index ? shape.index.array[j] : j
      v.fromBufferAttribute(position,k).applyMatrix4(child.matrixWorld).toArray(pos,i)
      v.fromBufferAttribute(n,k).applyNormalMatrix(normal).toArray(normals,i)
      color.toArray(colors,i)
      i+=3
    }
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  const mesh=new T.Mesh(geo,surface)
  mesh.castShadow=mesh.receiveShadow=true
  return mesh
}

export function house(parent,x,y,z,scale,roof,level=1,hotel=false) {
  const g=group(parent,x,y,z,scale)
  const w=level===2?1.03:.9
  const stories=hotel?level+1:level
  const h=stories*.48+.14
  box(g,hotel?0xf4e8c8:cream,0,h/2,0,w,h,.74)
  for(let n=0;n<stories;n++) {
    const floor=n*.48
    box(g,ivory,0,floor+.06,0,w+.08,.09,.79)
    for(const side of [-1,1]) {
      box(g,blue,w*.32*side,floor+.32,.379,.2,.26,.04)
      box(g,glass,w*.32*side,floor+.34,.402,.16,.17,.014)
      box(g,ivory,w*.32*side,floor+.18,.408,.24,.04,.07)
      box(g,glass,side*w*.5,floor+.32,.08,.025,.25,.26)
    }
    if(n) box(g,hotel?glass:roof,0,floor+.32,.38,.22,.25,.04)
  }
  box(g,walnut,0,.23,.38,.2,.37,.04)
  box(g,roof,0,.46,.45,.36,.06,.21).rotation.x=.22
  if(stories>=3 || hotel) {
    box(g,roof,0,h+.03,0,w+.18,.15,.89,true)
    box(g,ivory,0,h+.14,-.05,w*.7,.09,.56)
    if(hotel) {
      ball(g,roof,0,h+.16,-.05,.56,.55,.56)
      drum(g,gold,0,h+.43,0,.025,.31)
      box(g,red,.12,h+.55,0,.23,.14,.035)
      for(const side of [-1,1]) {
        drum(g,cream,side*.56,h*.38,0,.18,h*.76)
        drum(g,roof,side*.56,h*.76+.05,0,.23,.24,.08)
      }
    }
  } else {
    for(const side of [-1,1]) {
      box(g,roof,side*w*.267,h+.09,0,w*.7,.13,.97,true).rotation.z=-side*.51
    }
    box(g,ivory,.29,h+.25,-.18,.145,.46,.16)
    box(g,roof,.29,h+.48,-.18,.18,.06,.19)
    ball(g,cream,0,h-.05,0,w*.83,.37,.74)
  }
  return g
}

export function shop(parent,x,y,z,size,color) {
  const g=group(parent,x,y,z,size)
  box(g,cream,0,.39,0,1.14,.74,.87)
  box(g,glass,0,.42,.44,.96,.48,.035)
  box(g,walnut,0,.19,.51,1.15,.25,.24)
  for(let i=-3;i<=3;i++) {
    const c=i%2?color:ivory
    box(g,c,i*.18,.78,.1,.185,.13,1.14).rotation.x=.26
    ball(g,c,i*.18,.62,.64,.19,.22,.15)
    ball(g,[gold,red,0x87cb37][(i+3)%3],i*.145,.37,.51,.16)
  }
  return g
}

export function tree(parent,x,y,z,size,kind=0) {
  const g=group(parent,x,y,z,size)
  drum(g,walnut,0,.4,0,.094,.8,.75,7)
  if(!kind) {
    ball(g,0x289d52,0,.85,0,.87,1,.77,8)
    ball(g,0x77cc3c,-.03,1.11,.04,.7,.68,.67,8)
  } else {
    for(let i=0;i<7;i++) {
      const branch=group(g,0,.85,0)
      branch.rotation.y=i*TAU/7
      const c=[0x1eaa67,0x58c73a,0x82d52d][i%3]
      ball(branch,c,0,.07,.29,.32,.135,.8,8).rotation.x=i%2?-.36:.12
      ball(branch,c,0,i%2?.095:-.09,.61,.245,.105,.52,8).rotation.x=i%2?.47:.78
    }
    ball(g,walnut,.1,.82,.14,.22)
    ball(g,0xcf7f31,-.08,.77,.15,.19)
  }
}

// Each character has a separate articulated body and feet. The face always
// looks slightly towards the camera, even halfway around the island.
export function animal(id, teamColor) {
  const root=group(),model=group(),base=group()
  const coat=[ivory,0xff912e,0x9d6143,0xeb8842,0x253556,0xffdee4][id]
  const cap=[navy,0x713518,0x0ab5b3,red,blue,0xff658b][id]
  const bird=id===0||id===4
  const head=group(model,0,.83,0)
  ball(model,coat,0,.39,0,.56,.67,.48,16)
  ball(model,ivory,0,.38,.105,.46,.54,.37)
  ball(head,coat,0,0,0,.87,.78,.75,22)
  if(!bird)ball(head,ivory,0,-.127,.23,.66,.42,.36,16)
  if(id===4)for(const i of [-1,1])ball(head,ivory,i*.14,-.055,.207,.48,.59,.43,16)
  for(const sign of [-1,1]) {
    const z=id===4?.421:.357
    ball(head,0x182640,sign*.166,.005,z,.102,.14,.074,14)
    ball(head,0xffffff,sign*.166-.014,.036,z+.031,.035)
    ball(head,0xff9685,sign*.26,-.08,.313,.112,.055,.06)
    ball(model,coat,sign*.275,.415,0,.18,.38,.23).rotation.z=sign*.56
    if(id===1 || id===3) {
      drum(head,coat,sign*.292,.288,0,.18,.38,.05,8).rotation.z=-sign*.34
      drum(head,0xffab95,sign*.3,.304,.089,.089,.235,.02,8).rotation.z=-sign*.34
    }
    if(id===2)ball(head,coat,sign*.37,.13,0,.22,.21,.16)
    if(id===4)ring(head,0xffc341,sign*.17,.014,z+.041,.148,.09)
    if(id===5) {
      const ear=group(head,sign*.17,.41,0)
      ear.rotation.z=-sign*.3
      ball(ear,coat,0,.085,0,.19,.53,.16)
      ball(ear,0xff7894,0,.13,.045,.125,.39,.09)
    }
  }
  if(bird) {
    ball(head,0xff9e11,0,-.143,.4,.24,.125,.18)
    ball(head,0xffb62c,0,-.102,.406,.29,.114,.23)
  } else {
    ball(head,navy,0,-.098,.416,.118,.078,.062)
    ball(head,0x9b3543,0,-.19,.397,.118,.059,.045)
  }
  if(id===0 || id===3) {
    drum(head,cap,0,.3,0,.375,.12,1.06,20)
    ball(head,id===0?ivory:cap,0,.386,0,.845,.27,.78,20)
    ball(head,cap,0,.278,.287,.62,.068,.39)
    ball(head,gold,0,.386,.375,.143,.13,.055)
  } else if(id===1) {
    for(const i of [-1,1]) {
      ball(head,cap,i*.132,.264,.269,.255,.197,.117)
      ball(head,glass,i*.132,.272,.29,.205,.15,.104)
    }
  } else if(id===2) {
    ball(head,cap,0,.293,0,.787,.349,.71)
    drum(head,cap,0,.23,0,.394,.08)
    ball(head,cap,0,.48,0,.187)
  } else if(id===5) {
    for(let i=0;i<5;i++) ball(head,cap,.27+Math.cos(i*TAU/5)*.08,.26+Math.sin(i*TAU/5)*.08,.27,.136)
    ball(head,gold,.27,.26,.32,.106)
  }
  const scarf=id===0?red:teamColor
  drum(model,scarf,0,.552,0,.32,.12)
  box(model,scarf,.17,.487,.236,.123,.3,.072,true).rotation.z=.52
  drum(base,teamColor,0,.038,0,.476,.073,1,24)
  ring(base,ivory,0,.078,0,.411,.046).rotation.x=Math.PI/2
  const torso=bake(model)
  root.add(bake(base),torso)
  const feet=[-1,1].map(side=>{
    const foot=group()
    ball(foot,bird?0xff9017:coat,side*.149,.163,.062,.25,.165,.35)
    const sole=bake(foot)
    root.add(sole)
    return sole
  })
  return {root,torso,feet}
}
