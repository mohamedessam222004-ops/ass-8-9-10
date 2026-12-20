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
// header buttons: visitors get "Sign In" + "Sign Up"; a signed-in user gets "Sign out" (signing out is the only way
// back to the landing page). There is no "Dashboard" button: the logo and "Home" open the dashboard (auth.js).
// The session is read from storage too, because on some pages this file loads before auth.js.
// Pages with their own sign out button (#signOut) keep it.
const signedIn=!!(window.ArriveAuth?.getSession()||localStorage.getItem('arrive_session')||sessionStorage.getItem('arrive_session'));
document.querySelectorAll('header .cta:not(#signOut)').forEach(a => {
  if (signedIn) {
    a.textContent='Sign out';a.href='#';a.id='headerSignOut';
    a.addEventListener('click',async e=>{
      e.preventDefault();
      if(window.ArriveAuth)await window.ArriveAuth.logout();
      else['arrive_session','arrive_chat'].forEach(k=>{localStorage.removeItem(k);sessionStorage.removeItem(k)});
      location.href='index.html';
    });
  } else {
    // both buttons in one group, so the header's space-between layout keeps them side by side
    const group=document.createElement('div'),signInBtn=document.createElement('a');
    group.className='cta-group';
    signInBtn.className='btn cta cta-ghost';signInBtn.href='signin.html';signInBtn.textContent='Sign In';
    a.href='signup.html';a.textContent='Sign Up';
    a.before(group);group.append(signInBtn,a);
  }
});
// small screens hide the header buttons (.cta), so the same actions are added at the end of the burger menu
// (Sign In + Sign Up, or Sign out). style.css shows .nav-cta only on small screens.
if(menu&&!menu.querySelector('.nav-cta'))document.querySelectorAll('header .cta').forEach(cta=>{
  const li=document.createElement('li'),a=document.createElement('a');
  li.className='nav-cta';a.href=cta.getAttribute('href');a.textContent=cta.textContent;
  // a button with its own handler (Sign out) keeps working: the menu item clicks the real button
  if(cta.id)a.addEventListener('click',e=>{e.preventDefault();cta.click()});
  li.append(a);menu.append(li);
});
