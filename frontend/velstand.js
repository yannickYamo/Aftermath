// Fixed forward pass for the hash-locked VelStand ONNX graph, CPU float32.
export function network(tensors) {
  const mean=tensors['obs_normalizer._mean'],std=tensors['onnx::Div_24']
  const input=new Float32Array(61)
  const layers=[0,2,4,6].map(i=>{
    const bias=tensors['mlp.'+i+'.bias']
    return {bias,W:tensors['mlp.'+i+'.weight'],out:new Float32Array(bias.length)}
  })
  return obs=>{
    for(let j=0;j<61;j++)input[j]=Math.fround(obs[j]-mean[j])/std[j]
    let x=input
    for(const {bias,W,out} of layers){
      let k=0
      for(let i=0;i<bias.length;i++){
        let sum=bias[i]
        for(let j=0;j<x.length;j++)sum+=W[k++]*x[j]
        const y=Math.fround(sum)
        out[i]=y<0&&out.length!==14?Math.expm1(y):y
      }
      x=out
    }
    return x.slice()
  }
}
