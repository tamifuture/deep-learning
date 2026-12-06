// For tests on an occupied desktop. No native pointer-lock method is called.
// The game receives DOM transitions and relative motion in this browser page only.
export async function useVirtualPointer(page) {
  await page.addInitScript(()=>{
    let element=null
    Object.defineProperty(document,'pointerLockElement',{get:()=>element})
    Object.defineProperty(Element.prototype,'requestPointerLock',{value:async function(){
      element=this
      queueMicrotask(()=>document.dispatchEvent(new Event('pointerlockchange')))
    }})
    Object.defineProperty(document,'exitPointerLock',{value:()=>{
      element=null
      queueMicrotask(()=>document.dispatchEvent(new Event('pointerlockchange')))
    }})
  })
  let lastX,lastY
  const move=page.mouse.move.bind(page.mouse)
  page.mouse.move=async(x,y,options)=>{
    const dx=lastX===undefined?0:x-lastX,dy=lastY===undefined?0:y-lastY
    lastX=x;lastY=y
    const handled=await page.evaluate(([movementX,movementY])=>{
      if(!document.pointerLockElement)return false
      document.dispatchEvent(new MouseEvent('mousemove',{movementX,movementY,bubbles:true}))
      return true
    },[dx,dy])
    if(!handled)await move(x,y,options)
  }
}
