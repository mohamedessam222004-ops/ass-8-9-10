const header=document.querySelector('header');
addEventListener('scroll',()=>header.classList.toggle('scrolled',scrollY>10));
const burger=document.querySelector('.burger'),menu=document.querySelector('nav ul');
burger?.addEventListener('click',()=>{const o=menu.classList.toggle('open');burger.setAttribute('aria-expanded',o)});
// animate stats when visible
const nums=document.querySelectorAll('[data-count]');
if(nums.length){const io=new IntersectionObserver(es=>es.forEach(e=>{if(!e.isIntersecting)return;io.unobserve(e.target);
const el=e.target,end=+el.dataset.count,suf=el.dataset.suffix||'';let t0;
const tick=t=>{t0??=t;const p=Math.min((t-t0)/1200,1);el.textContent=Math.round(end*p)+suf;if(p<1)requestAnimationFrame(tick)};
requestAnimationFrame(tick)}),{threshold:.6});nums.forEach(n=>io.observe(n));}
