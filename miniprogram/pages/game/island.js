// The same orthographic projection drives WebGL and the native tappable labels.
// Coordinates are in blocks. X goes east, Z goes south and Y is height.
const tau = Math.PI * 2
const scaleX = 4.76
const scaleY = 4.26
const rise = 0.8
const lift = 0.6
const center = 0.45
const azimuth = turn => 0.13 + turn * tau / 4
const coordinates = tile => [tile.left / 12.5 - 3.5, tile.top / 12.5 - 3.5]

function project(tile, turn) {
  const [x, z] = coordinates(tile)
  const a = azimuth(turn)
  const horizontal = x * Math.cos(a) + z * Math.sin(a)
  const depth = z * Math.cos(a) - x * Math.sin(a)
  return {
    x: 50 + 50 * horizontal / scaleX,
    y: 50 + 50 * (depth * rise - 0.27 * lift + center) / scaleY
  }
}

// Flat vertex colours keep this renderer compact, with no textures or downloads.
const palette = Object.create(null)
function rgb(hex) {
  if (!palette[hex]) {
    const n = parseInt(hex.slice(1), 16)
    palette[hex] = [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
  }
  return palette[hex]
}
class Mesh {
  constructor() {
    this.vertices = []
    this.effect = 0
  }
  triangle(a, b, c, hex, shade = 1) {
    const [r, g, blue] = rgb(hex)
    for (const p of [a, b, c]) {
      this.vertices.push(p[0], p[1], p[2], r * shade, g * shade, blue * shade, this.effect)
    }
  }
  quad(a, b, c, d, hex, shade) {
    this.triangle(a, b, c, hex, shade)
    this.triangle(c, d, a, hex, shade)
  }
  // Box/cylinder Y denotes bottom, not centre.
  box(x, y, z, width, height, depth, color) {
    const u = width / 2
    const v = depth / 2
    const corners = [[x-u,y,z-v], [x+u,y,z-v], [x+u,y,z+v], [x-u,y,z+v]]
    const top = corners.map(p => [p[0], y+height, p[2]])
    for (let i=0; i<4; i++) {
      const n = (i+1)%4
      this.quad(corners[i], corners[n], top[n], top[i], color, [0.72,0.78,0.92,0.85][i])
    }
    this.quad(top[0],top[1],top[2],top[3],color)
  }
  round(x, y, z, r, h, color, radiusTop = r, count = 10) {
    function point(i, r, y) {
      return [x + r * Math.cos(i*tau/count), y, z + r * Math.sin(i*tau/count)]
    }
    for (let i=0;i<count;i++) {
      const a = point(i, r, y), b = point(i+1, r, y)
      const c = point(i+1, radiusTop, y+h), d = point(i, radiusTop, y+h)
      const shade = 0.84 - 0.14 * Math.cos(tau*(i+0.5)/count + 0.7)
      if (h) this.quad(a,b,c,d,color,shade)
      if (radiusTop) this.triangle(c,d,[x,y+h,z],color)
    }
  }
  roof(x, y, z, w, d, h, color) {
    const a = [x-w/2,y,z-d/2], b = [x+w/2,y,z-d/2]
    const c = [x+w/2,y,z+d/2], e = [x-w/2,y,z+d/2]
    const peak = [x,y+h,z]
    this.triangle(a,b,peak,color,0.84)
    this.triangle(b,c,peak,color,0.69)
    this.triangle(c,e,peak,color,1)
    this.triangle(e,a,peak,color,0.9)
  }
  finish() { return new Float32Array(this.vertices) }
}

const sand = '#ffdd93'
const coral = '#ff5e45'
const cream = '#fff9e3'
const navy = '#165883'
const sky = '#62d3ed'
const gold = '#ffb226'
const brown = '#b36531'
const grass = '#91db56'

function palm(m, x, y, z, s) {
  m.round(x+0.05,y+0.002,z+0.02,s*0.22,0,'#74b552')
  m.round(x,y+0.004,z,s*0.12,0,'#569b51')
  m.round(x,y,z,s*0.06,0.64*s,brown,0.035*s,6)
  const ty = y+0.64*s
  for (let i=0;i<7;i++) {
    const a = i*tau/7
    const p = (r, h, offset) => [x + r*s*Math.cos(a+offset), ty+h*s, z + r*s*Math.sin(a+offset)]
    const tip = p(0.42, i%2 ? -0.14 : -0.05,0)
    const k = p(0.23,0.14,0)
    const c = [x,ty,z]
    m.quad(c,p(0.17,0.07,0.58),tip,k,'#0baa68')
    m.quad(c,p(0.17,0.07,-0.58),tip,k,'#6ed535')
  }
}

function house(m,x,y,z,level,roof) {
  const h = level*0.175 + 0.12
  m.round(x+0.048,y+0.003,z-0.018,0.384,0,y===0.27 ? '#ceb273' : '#70b445')
  m.box(x,y,z,0.57,h,0.49,cream)
  for (let j=0;j<level;j++) {
    for (const side of [-1,1]) {
      m.box(x+side*0.14,y+0.086+j*0.17,z,0.105,0.11,0.508,navy)
      m.box(x,y+0.094+j*0.17,z+side*0.1,0.59,0.105,0.09,sky)
    }
  }
  m.box(x,y,z+0.25,0.08,0.16,0.01,brown)
  m.roof(x,y+h,z,0.72,0.65,0.23,roof)
  if (level>1) m.box(x+0.17,y+h,z-0.14,0.115,0.24,0.12,cream)
  if (level>2) m.box(x,y+h-0.24,z+0.225,0.64,0.054,0.2,roof)
}

function lighthouse(m,x,y,z,s) {
  let r = 0.29*s
  if (s>1) m.round(x+0.1,y+0.007,z+0.04,0.39*s,0,'#64ac47')
  for (let i=0;i<5;i++) {
    m.round(x,y,z,r,0.245*s,i%2 ? coral : cream,r-0.027*s)
    y += 0.245*s
    r -= 0.027*s
  }
  m.round(x,y,z,0.253*s,0.08*s,navy)
  m.round(x,y+0.08*s,z,0.18*s,0.23*s,'#ffe447')
  m.round(x,y+0.31*s,z,0.25*s,0.22*s,coral,0)
  m.round(x,y+0.5*s,z,0.024*s,0.19*s,cream)
}

function sailboat(m,x,z,size) {
  m.round(x,0.018,z,0.29*size,0.12*size,cream,0.34*size,7)
  m.round(x,0.135*size,z,0.27*size,0.032*size,brown)
  m.box(x,0.15*size,z,0.025*size,0.7*size,0.03*size,navy)
  m.triangle([x,0.82*size,z],[x-0.31*size,0.25*size,z+0.06],[x,0.23*size,z],cream)
  m.triangle([x,0.7*size,z],[x+0.22*size,0.29*size,z-0.06],[x,0.28*size,z],gold)
}

function landscape() {
  const m = new Mesh()
  m.effect = 1
  m.quad([-12,0,-12],[12,0,-12],[12,0,12],[-12,0,12],'#14bacc')
  m.effect = 0
  // Inner harbour, terraced gardens, boardwalk, lighthouse and an open lagoon.
  m.round(-0.43,0,-0.38,2.41,0.13,sand,2.28,18)
  m.round(-0.54,0.13,-0.49,2.03,0.08,grass,1.89,14)
  m.round(-0.57,0.2,-0.97,1.35,0.43,'#cfa477',1.13,12)
  m.round(-0.57,0.63,-0.97,1.15,0.08,'#8ed858',1.1,12)
  lighthouse(m,-0.53,0.71,-1.1,1.2)
  for (const [x,y,z,s] of [
    [-1.2,0.71,-0.85,1.2],[0.12,0.71,-1.01,0.8],[-2.05,0.21,0.04,1.28],
    [-1.88,0.21,0.71,0.95],[0.8,0.21,0.44,1.1],[1.42,0.13,-1.27,1.45],
    [-1.3,0.13,1.32,1.55],[-1.67,0.13,1.15,0.85],[1.16,0.13,0.98,0.7]
  ]) palm(m,x,y,z,s)
  house(m,-1.35,0.21,0.12,2,coral)
  house(m,-0.51,0.21,0.49,1,'#2987e6')
  house(m,0.34,0.21,0.53,2,gold)
  house(m,-0.91,0.21,0.96,1,coral)
  house(m,0.96,0.21,-0.35,2,'#13bfad')
  for (let j=0;j<15;j++) {
    m.box(0.06,0.13,1.02+0.124*j,0.61,0.062,0.11,'#cb8957')
    if (!(j%4)) for (const side of [-1,1]) m.round(0.06+side*0.29,0,1.02+j*0.124,0.04,0.31,brown)
  }
  sailboat(m,1,2.16,1.3)
  sailboat(m,2.34,-1.75,1)
  sailboat(m,-2.33,1.85,0.72)
  // Bright beach parasols with striped fabric.
  for (const [x,z] of [[0.63,1.29],[-0.53,1.56],[1.4,0.27]]) {
    m.box(x,0.13,z,0.03,0.39,0.03,cream)
    const p = i => [x + 0.26*Math.cos(i*tau/10),0.42,z+0.26*Math.sin(i*tau/10)]
    for (let i=0;i<10;i++) m.triangle(p(i),p(i+1),[x,0.59,z],i%2 ? cream : x<0 ? sky : coral)
  }
  return m.finish()
}

function landmark(m,t,x,z,roof) {
  const level = t.level
  if (t.building==='hotel') {
    const h = 0.2+0.2*level
    m.box(x,0.27,z,0.72,h,0.55,cream)
    for (let j=0;j<level;j++) m.box(x,0.41+j*0.2,z,0.73,0.115,0.56,sky)
    m.box(x,0.27+h,z,0.84,0.08,0.67,roof)
    m.box(x,0.35+h,z,0.51,0.07,0.36,cream)
    m.box(x,0.42+h,z,0.42,0.02,0.29,sky)
  } else if (t.building==='yard') {
    m.box(x,0.27,z,0.75,0.22+0.13*level,0.64,cream)
    m.box(x,0.27,z+0.31,0.43,0.15*level+0.05,0.06,navy)
    m.roof(x,0.49+0.13*level,z,0.82,0.73,0.11,roof)
    m.box(x-0.32,0.3,z-0.21,0.07,0.87,0.07,gold)
    m.box(x-0.07,1.12,z-0.21,0.69,0.08,0.09,gold)
    m.box(x+0.23,0.84,z-0.21,0.026,0.31,0.02,navy)
  } else {
    m.box(x,0.27,z,0.67,0.13*level+0.1,0.52,'#f2c184')
    for (let j=-3;j<=3;j++) m.box(x+0.114*j,0.37+0.13*level,z,0.114,0.16,0.72,j%2 ? roof : cream)
    m.box(x,0.27,z+0.27,0.64,0.15,0.06,coral)
  }
}

function plots(tiles) {
  const m = new Mesh()
  for (const t of tiles) {
    const [x,z] = coordinates(t)
    const ground = {start:'#46bffc',shop:'#ff9375',park:grass,bank:gold,chance:'#c496ff'}[t.type] ||
      (t.size==='large' ? '#ffd978' : '#fff1bf')
    m.box(x,0,z,0.975,0.21,0.975,t.color || '#bd905b')
    m.box(x,0.21,z,0.96,0.06,0.96,t.current ? '#fff461' : ground)
    if (t.level && t.size==='large') landmark(m,t,x,z,t.color)
    else if (t.level) house(m,x,0.27,z,t.level,t.color)
    else if (t.type==='bank') {
      m.box(x,0.27,z,0.71,0.08,0.55,cream)
      for (let j=-1;j<=1;j++) m.round(x+j*0.23,0.35,z,0.072,0.35,cream)
      m.roof(x,0.7,z,0.78,0.68,0.22,navy)
    } else if (t.type==='park') palm(m,x,0.27,z,0.98)
    else if (t.type==='shop') landmark(m,{level:1},x,z,coral)
    else if (t.type==='start') {
      if (!t.count) lighthouse(m,x,0.27,z,0.47)
    }
    else if (t.type==='chance') {
      m.round(x,0.27,z,0.16,0.33,sky)
      m.round(x,0.6,z,0.16,0.08,cream,0.08)
      m.round(x,0.68,z,0.08,0.12,brown)
    } else if (t.size==='large') {
      for (const side of [-1,1]) {
        m.box(x+side*0.23,0.27,z,0.075,0.42,0.08,brown)
      }
      m.box(x,0.49,z,0.66,0.28,0.1,'#ff8627')
      m.box(x,0.6,z,0.22,0.06,0.12,cream)
      m.box(x,0.53,z,0.06,0.2,0.12,cream)
    } else {
      m.box(x,0.27,z,0.67,0.018,0.57,'#aada76')
      m.round(x-0.2,0.29,z-0.12,0.105,0.15,'#38ae5e',0.068,7)
      m.round(x-0.03,0.29,z-0.09,0.077,0.09,'#6cb63e',0.054,7)
      m.box(x+0.18,0.295,z-0.06,0.045,0.19,0.04,brown)
      m.box(x+0.18,0.4,z-0.06,0.22,0.1,0.055,cream)
    }
    if (t.barrierTeam) {
      m.round(x+0.28,0.28,z+0.2,0.127,0.26,coral,0.085)
      m.round(x+0.28,0.54,z+0.2,0.082,0.08,cream,0.07)
      m.round(x+0.28,0.62,z+0.2,0.07,0.09,coral,0.03)
    }
  }
  return m.finish()
}

// A miniature mascot on a team-coloured base, oriented towards the camera.
function mascot(m,player,x,y,z,s,angle) {
  const coat = [cream,'#ff9431','#b67a52','#ec9a46',navy,'#ffe5ed'][player.avatar]
  const a = player.avatar
  const dark = '#152b49'
  const dot = (u,v,w,r,h,color,top=r) => {
    const px = x+s*(u*Math.cos(angle)-w*Math.sin(angle))
    const pz = z+s*(u*Math.sin(angle)+w*Math.cos(angle))
    m.round(px,y+s*v,pz,s*r,s*h,color,s*top,8)
  }
  dot(0,0,0,1.18,0.22,player.active ? gold : cream)
  dot(0,0.22,0,1.1,0.29,player.color)
  dot(0,0.5,0,0.9,0.82,player.color,0.49)
  dot(0,1.2,0,0.62,0.42,coat,1)
  dot(0,1.61,0,1,0.64,coat,0.81)
  dot(0,2.24,0,0.81,0.29,coat,0.47)
  dot(0,1.54,0.77,0.36,0.26,cream,0.33)
  for (const side of [-1,1]) {
    dot(side*0.37,1.91,0.71,0.137,0.21,dark)
    if (a===1 || a===3) dot(side*0.61,2.28,-0.16,0.37,0.6,coat,0)
    if (a===2) dot(side*0.8,1.85,-0.03,0.28,0.33,coat)
    if (a===5) {
      dot(side*0.4,2.28,-0.16,0.25,0.95,coat,0.18)
      dot(side*0.4,2.4,0.01,0.11,0.8,'#ff8cab',0.09)
    }
  }
  dot(0,1.81,1.02,0.16,0.18,a===0 || a===4 ? gold : dark)
  if (a===0 || a===2 || a===3) {
    dot(0,2.35,0,0.92,0.16,a===0 ? navy : a===2 ? '#009da8' : coral)
    dot(0,2.5,0,0.83,0.31,a===0 ? cream : a===2 ? '#36d6d4' : coral,0.56)
  }
  if (player.active) {
    m.effect = m.effect===3 ? 4 : 2
    m.round(x,y+0.21+3.05*s,z,0.017,0.24,gold,0.19,5)
    m.effect = 0
  }
}

function pieces(room, turn, motion) {
  const m = new Mesh()
  const a = azimuth(turn)
  const tiles = room.tiles
  const groups = {}
  for (const player of room.players) {
    if (player.out) continue
    const pos = motion && motion.id===player.id ? motion.pos : player.pos
    if (!groups[pos]) groups[pos] = []
    groups[pos].push(player)
  }
  for (const id of Object.keys(groups)) {
    const group = groups[id]
    const t = tiles[id]
    const [x,z] = coordinates(t)
    for (let i=0;i<group.length;i++) {
      const player = group[i]
      const s = group.length>3 ? 0.12 : group.length>1 ? 0.16 : 0.23
      const dx = s*2.34*((i%3)-(Math.min(3,group.length-3*Math.floor(i/3))-1)/2)
      const dz = group.length>3 ? (Math.floor(i/3)-0.5)*s*2.45 : 0
      const px = x+dx*Math.cos(a)-dz*Math.sin(a)
      const pz = z+dx*Math.sin(a)+dz*Math.cos(a)
      const y = t.level ? 0.56+0.19*t.level : t.type==='start' || t.size==='small' ? 0.33 : 0.79
      m.effect = motion && motion.id===player.id ? 3 : 0
      mascot(m,player,px,y,pz,s,a)
    }
  }
  return m.finish()
}

const vertexSource = [
  'attribute vec3 pos;',
  'attribute vec3 tint;',
  'attribute float fx;',
  'uniform vec2 axis;',
  'uniform vec3 travel;',
  'uniform mediump float clock;',
  'varying vec3 color;',
  'varying vec2 water;',
  'varying float sea;',
  'void main(){',
  'vec3 p=pos;',
  'if (fx>=3.0) p+=travel;',
  'float x = dot(p.xz,axis);',
  'float z = dot(p.xz,vec2(-axis.y,axis.x));',
  'float y = p.y + (fx==2.0 || fx==4.0 ? sin(clock*4.0)*0.07 : 0.0);',
  'gl_Position=vec4(x/'+scaleX+', (y*'+lift+'-z*'+rise+'-'+center+')/'+scaleY+', -(z*'+lift+'+y*'+rise+')/15.0, 1.0);',
  'water=pos.xz; sea=fx==1.0 ? 1.0 : 0.0; color=tint;',
  '}'
].join('\n')
const fragmentSource = [
  'precision mediump float;',
  'varying vec3 color; varying vec2 water; varying float sea;',
  'uniform float clock;',
  'void main(){',
  'vec3 c=color;',
  'if(sea>0.5){',
  'float t=clock*1.3;',
  'float r=sin(24.0*water.y+t+sin(water.x*5.0+water.y))+sin(9.0*water.x-clock+water.y*7.0);',
  'float depth=length(water+vec2(0.43,0.38));',
  'float crosswind=sin(water.x*3.0+water.y*4.0+t);',
  'c=mix(c,vec3(0.24,0.94,0.86),0.38+r*0.07+crosswind*0.06);',
  'c=mix(c,vec3(0.05,0.54,0.84),smoothstep(3.1,6.8,depth));',
  'c=mix(c,vec3(0.55,0.98,0.92),1.0-smoothstep(2.4,2.8,depth));',
  'if(abs(depth-2.41-0.04*r)<0.03 || (r>1.89 && crosswind>0.2)) c=vec3(0.78,0.99,0.99);',
  '} gl_FragColor=vec4(c,1.0);',
  '}'
].join('\n')

function createScene(canvas, size) {
  canvas.width = canvas.height = Math.min(Math.round(size),1024)
  const gl = canvas.getContext('webgl', {alpha:false, antialias:true})
  if (!gl) throw Error('设备不支持 WebGL')
  const program = gl.createProgram()
  for (const [type, src] of [[gl.VERTEX_SHADER,vertexSource],[gl.FRAGMENT_SHADER,fragmentSource]]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader,src)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
    gl.attachShader(program,shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  gl.viewport(0,0,canvas.width,canvas.height)
  gl.enable(gl.DEPTH_TEST)
  const axis = gl.getUniformLocation(program,'axis')
  const travel = gl.getUniformLocation(program,'travel')
  const time = gl.getUniformLocation(program,'clock')
  const channels = ['pos','tint','fx'].map(name => gl.getAttribLocation(program,name))
  for (const index of channels) gl.enableVertexAttribArray(index)
  const buffers = [0,1,2].map(() => ({buffer:gl.createBuffer(),count:0}))
  function upload(i, values) {
    gl.bindBuffer(gl.ARRAY_BUFFER,buffers[i].buffer)
    gl.bufferData(gl.ARRAY_BUFFER,values,i===0 ? gl.STATIC_DRAW : gl.DYNAMIC_DRAW)
    buffers[i].count = values.length/7
  }
  upload(0,landscape())
  const start = Date.now()
  let frame, last = 0, running = false, angle = 0, previous, hop
  function draw() {
    last = Date.now()
    gl.clearColor(0.2,0.8,0.93,1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.uniform1f(time, ((last-start)%62832)/1000)
    gl.uniform2f(axis,Math.cos(angle),Math.sin(angle))
    if (hop) {
      // Travel horizontally and arc over the next block in one 100 ms step.
      const t = Math.min(1,Math.max(0,(last-hop.start)/100))
      gl.uniform3f(travel,hop.x*(1-t),1.4*t*(1-t),hop.z*(1-t))
      if (t===1) hop = null
    } else gl.uniform3f(travel,0,0,0)
    for (const {buffer,count} of buffers) {
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
      for (let j=0;j<3;j++) gl.vertexAttribPointer(channels[j],j===2 ? 1 : 3,gl.FLOAT,false,28,j*12)
      gl.drawArrays(gl.TRIANGLES,0,count)
    }
  }
  function tick() {
    if (!running) return
    if (hop || Date.now()-last>60) draw()
    frame = canvas.requestAnimationFrame(tick)
  }
  function pause() {
    if (running) canvas.cancelAnimationFrame(frame)
    running = false
  }
  return {
    update(room, turn, motion) {
      angle = azimuth(turn)
      hop = null
      if (motion && motion.from!==undefined) {
        const [x,z] = coordinates(room.tiles[motion.from])
        const [toX,toZ] = coordinates(room.tiles[motion.pos])
        hop = { start:Date.now(), x:x-toX, z:z-toZ }
      }
      if (previous !== room.tiles) {
        upload(1,plots(room.tiles))
        previous = room.tiles
      }
      upload(2,pieces(room,turn,motion))
      draw()
      if (!running) {
        running = true
        frame = canvas.requestAnimationFrame(tick)
      }
    },
    pause,
    destroy() {
      pause()
      for (const {buffer} of buffers) gl.deleteBuffer(buffer)
      gl.deleteProgram(program)
    }
  }
}

module.exports = { createScene, project }
