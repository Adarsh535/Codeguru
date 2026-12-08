/**
 * ADMIN LOGIN — dark glowing split card (matches the reference "Most Secure
 * Login Form" design: form on the left, a glowing lock + step checklist on
 * the right that checks off Credentials → Security check → Authentication,
 * then the left panel swaps to a "Welcome back!" success card).
 */
import React, { useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Mail, LockKeyhole, Eye, EyeOff, KeyRound, AlertCircle, CheckCircle2, Circle, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const EASE = [0.22, 1, 0.36, 1];
const rise = {
  hidden: { opacity: 0, y: 14, filter: 'blur(6px)' },
  show: (i = 0) => ({
    opacity: 1, y: 0, filter: 'blur(0px)',
    transition: { duration: 0.7, delay: 0.1 + i * 0.07, ease: EASE },
    transitionEnd: { filter: 'none' }
  })
};

// Authenticating checklist (always visible on the right, fills in on submit)
const CHECK_STEPS = [
  { key: 'credentials', label: 'Credentials' },
  { key: 'security', label: 'Security check' },
  { key: 'auth', label: 'Authentication' }
];
const STEPS_IDLE = { credentials: false, security: false, auth: false };
const EMAIL_RE = /\S+@\S+\.\S+/;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export default function LoginView() {
  const { login, applySession } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [pendingUser, setPendingUser] = useState(null);
  const [needCode, setNeedCode] = useState(false);
  const [code, setCode] = useState('');
  const [capsOn, setCapsOn] = useState(false);
  const [shake, setShake] = useState(0);
  const [stepsDone, setStepsDone] = useState(STEPS_IDLE);
  const autoContinueTimer = useRef(null);

  const onKey = (e) => setCapsOn(Boolean(e.getModifierState && e.getModifierState('CapsLock')));
  const fail = (msg) => { setError(msg); setShake((n) => n + 1); };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!email || !password) {
      fail('Please fill in both Email and Password.');
      return;
    }
    if (needCode && !code.trim()) {
      fail('Enter the 6-digit code from your authenticator app.');
      return;
    }

    setIsSubmitting(true);
    setStepsDone(STEPS_IDLE);
    const t1 = setTimeout(() => setStepsDone((s) => ({ ...s, credentials: true })), 420);
    const t2 = setTimeout(() => setStepsDone((s) => ({ ...s, security: true })), 880);

    const [res] = await Promise.all([
      login(email, password, needCode ? code.trim() : undefined, { deferApply: true }),
      sleep(950) // keep the checklist on screen long enough to read, even on a fast reply
    ]);
    clearTimeout(t1);
    clearTimeout(t2);

    if (res.success) {
      setStepsDone({ credentials: true, security: true, auth: true });
      if (typeof res.backupCodesLeft === 'number') {
        window.alert(`Backup code used. ${res.backupCodesLeft} backup code(s) left. Make new ones in Security Center.`);
      }
      await sleep(350); // let the last checkmark land before the success card
      setIsSubmitting(false);
      setPendingUser(res.pendingUser);
      setIsSuccess(true);
      autoContinueTimer.current = setTimeout(() => applySession(res.pendingUser), 2600);
    } else {
      setIsSubmitting(false);
      setStepsDone(STEPS_IDLE);
      if (res.twoFactorRequired && !needCode) {
        setNeedCode(true); // password was right: ask for the app code
        return;
      }
      if (res.twoFactorRequired) setCode('');
      fail(res.message || 'Invalid Admin Credentials');
    }
  };

  const handleContinue = () => {
    if (autoContinueTimer.current) clearTimeout(autoContinueTimer.current);
    if (pendingUser) applySession(pendingUser);
  };

  const allChecked = stepsDone.credentials && stepsDone.security && stepsDone.auth;
  const rightDone = isSuccess || allChecked;
  const emailValid = EMAIL_RE.test(email);

  return (
    <div className="cg-login min-h-screen w-full relative overflow-hidden flex flex-col text-[#0f172a]">
      <div className="cg-login-bg" aria-hidden="true" />

      {/* TOP BAR */}
      <motion.header
        variants={rise} initial="hidden" animate="show" custom={0}
        className="relative z-20 flex items-center justify-between px-5 sm:px-10 pt-6"
      >
        <div className="flex items-center gap-2.5">
          <img src="/logo.png" alt="" className="w-8 h-8 rounded-full object-contain bg-[#0f172a]/[0.06] p-0.5" />
          <span className="text-[15px] font-extrabold tracking-tight">
            Code <span className="cg-serif text-[19px] font-normal">Guru</span><span className="text-[#6366f1]">.</span>
          </span>
        </div>
        <span className="hidden sm:block text-[10px] font-bold tracking-[0.28em] text-[#0f172a]/40 uppercase">
          Admin portal <span className="mx-1.5 opacity-50">/</span> Secure access
        </span>
      </motion.header>

      {/* MAIN */}
      <main className="relative z-10 flex-1 w-full max-w-[880px] mx-auto px-5 sm:px-8 py-8 flex items-center justify-center">
        <motion.div
          initial={{ opacity: 0, y: 30, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.8, delay: 0.15, ease: EASE }}
          className="w-full"
        >
          <motion.div
            key={shake}
            animate={shake ? { x: [0, -10, 9, -6, 4, 0] } : {}}
            transition={{ duration: 0.45 }}
            className="cg-login-card relative rounded-[28px] grid md:grid-cols-2 overflow-hidden"
          >
            {/* LEFT — form / success */}
            <div className="p-7 sm:p-9 flex flex-col justify-center min-h-[460px]">
              <AnimatePresence mode="wait" initial={false}>
                {isSuccess ? (
                  <motion.div
                    key="success"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.4, ease: EASE }}
                    className="flex flex-col items-center text-center gap-4"
                  >
                    <div className="relative w-14 h-14 rounded-full bg-emerald-50 border border-emerald-400/40 flex items-center justify-center">
                      <CheckCircle2 className="w-7 h-7 text-emerald-500" />
                      <span className="absolute inset-0 rounded-full border-2 border-emerald-400/60 animate-ping opacity-25" />
                    </div>
                    <div>
                      <h3 className="text-2xl font-extrabold tracking-[-0.02em]">
                        Welcome <span className="cg-serif font-normal">back!</span>
                      </h3>
                      <p className="mt-1.5 text-[13px] font-medium text-[#0f172a]/50">You&apos;re successfully signed in.</p>
                    </div>
                    <motion.button
                      type="button"
                      onClick={handleContinue}
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.98 }}
                      className="cg-login-btn group relative mt-1 h-[48px] w-full rounded-2xl flex items-center justify-center gap-2 text-[13px] font-extrabold tracking-tight cursor-pointer"
                    >
                      <span className="cg-login-btn-shine" aria-hidden="true" />
                      <span>Continue</span>
                      <ArrowRight className="w-4 h-4" />
                    </motion.button>
                  </motion.div>
                ) : (
                  <motion.div
                    key="form"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.4, ease: EASE }}
                  >
                    <h2 className="text-[26px] sm:text-[28px] font-extrabold tracking-[-0.02em] leading-none">
                      {needCode ? <>One more <span className="cg-serif font-normal">step.</span></> : <>Welcome <span className="cg-serif font-normal">back.</span></>}
                    </h2>
                    <p className="mt-2 text-[13px] text-[#0f172a]/50 font-medium">
                      {needCode ? 'Open your authenticator app and type the code.' : 'Sign in to continue to your account.'}
                    </p>

                    {/* ERROR */}
                    <AnimatePresence>
                      {error && (
                        <motion.div
                          role="alert"
                          initial={{ opacity: 0, height: 0, marginTop: 0 }}
                          animate={{ opacity: 1, height: 'auto', marginTop: 16 }}
                          exit={{ opacity: 0, height: 0, marginTop: 0 }}
                          className="overflow-hidden"
                        >
                          <div className="flex items-start gap-2 px-3.5 py-2.5 rounded-2xl bg-red-50 border border-red-500/25 text-red-700 text-xs font-bold">
                            <AlertCircle className="w-4 h-4 shrink-0 mt-px" />
                            <span>{error}</span>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <form onSubmit={handleSubmit} className="flex flex-col gap-4 mt-6" autoComplete="off" noValidate>
                      {/* EMAIL */}
                      <div className="flex flex-col gap-2">
                        <label htmlFor="cg-login-email" className="text-[10px] font-extrabold tracking-[0.2em] uppercase text-[#0f172a]/45">
                          Email
                        </label>
                        <div className="cg-login-field">
                          <Mail className="w-4 h-4 shrink-0 text-[#0f172a]/35" />
                          <input
                            id="cg-login-email"
                            type="text"
                            autoComplete="off"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            onKeyUp={onKey}
                            placeholder="admin@codeguru.com"
                            disabled={needCode || isSubmitting}
                          />
                          {emailValid && !needCode && <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />}
                        </div>
                      </div>

                      {/* PASSWORD */}
                      <div className="flex flex-col gap-2">
                        <label htmlFor="cg-login-pass" className="text-[10px] font-extrabold tracking-[0.2em] uppercase text-[#0f172a]/45">
                          Password
                        </label>
                        <div className="cg-login-field">
                          <LockKeyhole className="w-4 h-4 shrink-0 text-[#0f172a]/35" />
                          <input
                            id="cg-login-pass"
                            type={showPassword ? 'text' : 'password'}
                            autoComplete="new-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            onKeyUp={onKey}
                            onKeyDown={onKey}
                            placeholder="Enter your password"
                            disabled={needCode || isSubmitting}
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((v) => !v)}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            className="shrink-0 w-7 h-7 -mr-1 rounded-lg flex items-center justify-center text-[#0f172a]/40 hover:text-[#0f172a] hover:bg-[#0f172a]/[0.06] transition-colors cursor-pointer"
                          >
                            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                        <AnimatePresence>
                          {capsOn && !needCode && (
                            <motion.span
                              initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
                              className="text-[11px] font-bold text-amber-400"
                            >
                              Caps Lock is on
                            </motion.span>
                          )}
                        </AnimatePresence>
                      </div>

                      {/* 2-STEP CODE */}
                      <AnimatePresence>
                        {needCode && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.4, ease: EASE }}
                            className="overflow-hidden"
                          >
                            <div className="flex flex-col gap-2 pt-1">
                              <label htmlFor="cg-2fa-code" className="text-[10px] font-extrabold tracking-[0.2em] uppercase text-[#0f172a]/45">
                                6-digit code
                              </label>
                              <div className="cg-login-field">
                                <KeyRound className="w-4 h-4 shrink-0 text-[#0f172a]/35" />
                                <input
                                  id="cg-2fa-code"
                                  autoFocus
                                  inputMode="numeric"
                                  autoComplete="one-time-code"
                                  maxLength={11}
                                  value={code}
                                  onChange={(e) => setCode(e.target.value)}
                                  placeholder="123456"
                                  disabled={isSubmitting}
                                  className="!text-base !font-black tracking-[0.3em]"
                                />
                              </div>
                              <span className="text-[11px] font-medium text-[#0f172a]/45">
                                Lost your phone? Type one of your backup codes (like ABCDE-FGH23).
                              </span>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>

                      {/* SUBMIT */}
                      <motion.button
                        type="submit"
                        disabled={isSubmitting}
                        whileHover={{ y: -1 }}
                        whileTap={{ scale: 0.985 }}
                        className="cg-login-btn group relative mt-2 h-[50px] w-full rounded-2xl flex items-center justify-center text-[13px] font-extrabold tracking-tight cursor-pointer disabled:cursor-wait"
                      >
                        <span className="cg-login-btn-shine" aria-hidden="true" />
                        {isSubmitting ? (
                          <span className="flex items-center gap-2">
                            <LockKeyhole className="w-4 h-4" />
                            Authenticating…
                          </span>
                        ) : (
                          <span>{needCode ? 'Verify code' : 'Login'}</span>
                        )}
                      </motion.button>
                    </form>

                    <p className="mt-5 text-center text-[11px] font-medium text-[#0f172a]/45">
                      {needCode ? (
                        <button
                          type="button"
                          onClick={() => { setNeedCode(false); setCode(''); setError(''); }}
                          className="font-bold text-[#6366f1] hover:underline cursor-pointer"
                        >
                          ← Use a different account
                        </button>
                      ) : (
                        <>No account? <span className="font-bold text-[#6366f1]">Ask your institute owner</span></>
                      )}
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* RIGHT — glowing lock + checklist */}
            <div className="cg-login-panel-r border-t md:border-t-0 md:border-l border-[#0f172a]/[0.06] p-7 sm:p-9 flex flex-col items-center justify-center gap-8">
              <div className={`cg-login-lockring w-20 h-20 sm:w-24 sm:h-24 ${rightDone ? 'cg-login-lockring--done' : ''}`}>
                <AnimatePresence mode="wait" initial={false}>
                  {rightDone ? (
                    <motion.div key="done" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.35, ease: EASE }}>
                      <CheckCircle2 className="w-8 h-8 sm:w-9 sm:h-9 text-emerald-400" />
                    </motion.div>
                  ) : (
                    <motion.div
                      key="lock"
                      animate={isSubmitting ? { scale: [1, 1.1, 1] } : { scale: 1 }}
                      transition={{ duration: 1, repeat: isSubmitting ? Infinity : 0, ease: 'easeInOut' }}
                    >
                      <LockKeyhole className="w-7 h-7 sm:w-8 sm:h-8 text-[#6366f1]" />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <ul className="w-full max-w-[200px] flex flex-col">
                {CHECK_STEPS.map((step, idx) => {
                  const done = stepsDone[step.key] || isSuccess;
                  const isLast = idx === CHECK_STEPS.length - 1;
                  return (
                    <li key={step.key} className="flex items-stretch gap-2.5 text-[13px] font-bold">
                      <div className="flex flex-col items-center">
                        {done ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
                        ) : (
                          <Circle className="w-4 h-4 shrink-0 text-red-500/70" />
                        )}
                        {!isLast && (
                          <span
                            aria-hidden="true"
                            style={{ minHeight: '10px' }}
                            className={`w-px flex-1 my-1 transition-colors duration-300 ${done ? 'bg-emerald-400/60' : 'bg-red-500/35'}`}
                          />
                        )}
                      </div>
                      <span className={`pt-px pb-3 ${done ? 'text-[#0f172a]/85' : 'text-red-600/75'}`}>{step.label}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </motion.div>
        </motion.div>
      </main>

      {/* FOOTER */}
      <motion.footer
        variants={rise} initial="hidden" animate="show" custom={4}
        className="relative z-10 flex items-center justify-between px-5 sm:px-10 pb-5 text-[10px] font-bold tracking-[0.2em] uppercase text-[#0f172a]/30"
      >
        <span>© {new Date().getFullYear()} Code Guru</span>
        <span className="hidden sm:inline">Admin console</span>
      </motion.footer>
    </div>
  );
}
