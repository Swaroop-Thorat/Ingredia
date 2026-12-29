import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { Header } from './components/Header.jsx'
import { HomeView } from './components/HomeView.jsx'
import { CaptureView } from './components/CaptureView.jsx'
import { LoadingView } from './components/LoadingView.jsx'
import { VerifyView } from './components/VerifyView.jsx'
import { ResultsView } from './components/ResultsView.jsx'
import { useInsights } from './lib/useInsights.js'
import { AuthView } from './components/AuthView.jsx'
import { FamilyView } from './components/FamilyView.jsx'
import { analyzeLabel, extractLabel, personalizeLabel } from './lib/api.js'
import { revokePhoto } from './lib/imageUtils.js'
import { supabase } from './lib/supabase.js'

function App() {
  const [view, setView] = useState('home') // home | capture | loading | analyzing | verify | results | family | auth
  const [returnView, setReturnView] = useState('home')
  const [photos, setPhotos] = useState({ front: null, back: null, side: null })
  const [originalExtraction, setOriginalExtraction] = useState(null)
  const [confirmedLabel, setConfirmedLabel] = useState(null)
  const [analysisResult, setAnalysisResult] = useState(null)
  const insights = useInsights(confirmedLabel, analysisResult)
  const [requestError, setRequestError] = useState(null)

  const [user, setUser] = useState(null)
  const [familyProfiles, setFamilyProfiles] = useState([])
  const [familyLoading, setFamilyLoading] = useState(false)
  const [guestProfile, setGuestProfile] = useState(null)
  const [personalization, setPersonalization] = useState(null)
  const [personalLoading, setPersonalLoading] = useState(false)
  const [personalError, setPersonalError] = useState(null)

  const abortRef = useRef(null)
  const personalAbortRef = useRef(null)
  const accountId = useRef(null)

  useEffect(() => {
    if (!supabase) return
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextId = session?.user?.id ?? null
      if (accountId.current !== nextId) {
        accountId.current = nextId
        setFamilyProfiles([])
        clearPersonalization()
      }
      setUser(session?.user ?? null)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!supabase || !user) {
      setFamilyProfiles([])
      return
    }
    let active = true
    setFamilyLoading(true)
    supabase
      .from('family_members')
      .select('*')
      .order('created_at', { ascending: true })
      .then(({ data }) => {
        if (active) setFamilyProfiles(data || [])
      })
      .finally(() => {
        if (active) setFamilyLoading(false)
      })
    return () => {
      active = false
    }
  }, [user])

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
      personalAbortRef.current?.abort()
      revokePhoto(photos.front)
      revokePhoto(photos.back)
      revokePhoto(photos.side)
    }
  }, [])

  function handleSetPhoto(key, nextPhoto) {
    setPhotos(prev => {
      revokePhoto(prev[key])
      return { ...prev, [key]: nextPhoto }
    })
  }

  function clearPersonalization() {
    personalAbortRef.current?.abort()
    setPersonalLoading(false)
    setGuestProfile(null)
    setPersonalization(null)
    setPersonalError(null)
  }

  function resetScan() {
    abortRef.current?.abort()
    clearPersonalization()
    setPhotos(prev => {
      revokePhoto(prev.front)
      revokePhoto(prev.back)
      revokePhoto(prev.side)
      return { front: null, back: null, side: null }
    })
    setOriginalExtraction(null)
    setConfirmedLabel(null)
    setAnalysisResult(null)
    setRequestError(null)
  }

  function goHome() {
    resetScan()
    setView('home')
  }

  async function runPersonalization(confirmed, analysis, profiles) {
    if (!profiles?.length) return
    personalAbortRef.current?.abort()
    const controller = new AbortController()
    personalAbortRef.current = controller
    setPersonalLoading(true)
    setPersonalError(null)
    try {
      const res = await personalizeLabel(confirmed, analysis, profiles, controller.signal)
      if (!controller.signal.aborted) {
        setPersonalization(res.personalization)
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setPersonalError(err)
      }
    } finally {
      if (!controller.signal.aborted) {
        setPersonalLoading(false)
      }
    }
  }

  async function runExtraction() {
    if (!photos.front || !photos.back) return
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setRequestError(null)
    setView('loading')

    try {
      const res = await extractLabel(photos, controller.signal)
      if (controller.signal.aborted) return
      setOriginalExtraction(res.extraction)
      setConfirmedLabel(null)
      setAnalysisResult(null)
      setPersonalization(null)
      setView('verify')
    } catch (err) {
      if (controller.signal.aborted) return
      setRequestError(err)
    }
  }

  async function runAnalysis(confirmed) {
    abortRef.current?.abort()
    clearPersonalization()
    const controller = new AbortController()
    abortRef.current = controller
    setConfirmedLabel(confirmed)
    setRequestError(null)
    setView('analyzing')

    try {
      const res = await analyzeLabel(confirmed, controller.signal)
      if (controller.signal.aborted) return
      setAnalysisResult(res.analysis)
      setView('results')
      if (user && user.id === accountId.current && familyProfiles.length > 0) {
        runPersonalization(confirmed, res.analysis, familyProfiles)
      }
    } catch (err) {
      if (controller.signal.aborted) return
      setRequestError(err)
    }
  }

  function handleCancelRequest() {
    abortRef.current?.abort()
    setRequestError(null)
    setView(view === 'analyzing' ? 'verify' : 'capture')
  }

  async function handleSignOut() {
    if (supabase) await supabase.auth.signOut()
    if (view === 'family') goHome()
  }

  async function createFamilyProfile(data) {
    if (!supabase || !user) return
    const { data: created, error } = await supabase
      .from('family_members')
      .insert({
        user_id: user.id,
        name: data.name,
        age: data.age,
        dietary_preference: data.dietaryPreference,
        health_conditions: data.conditions,
        allergies: data.allergies,
        intolerances: data.intolerances,
      })
      .select()
      .single()
    if (!error && created && accountId.current === user.id) {
      setFamilyProfiles(prev => [...prev, created])
    }
  }

  async function updateFamilyProfile(id, data) {
    if (!supabase || !user) return
    const { data: updated, error } = await supabase
      .from('family_members')
      .update({
        name: data.name,
        age: data.age,
        dietary_preference: data.dietaryPreference,
        health_conditions: data.conditions,
        allergies: data.allergies,
        intolerances: data.intolerances,
      })
      .eq('id', id)
      .select()
      .single()
    if (!error && updated && accountId.current === user.id) {
      setFamilyProfiles(prev => prev.map(p => (p.id === id ? updated : p)))
    }
  }

  async function deleteFamilyProfile(id) {
    if (!supabase || !user) return
    const { error } = await supabase.from('family_members').delete().eq('id', id)
    if (!error && accountId.current === user.id) {
      setFamilyProfiles(prev => prev.filter(p => p.id !== id))
    }
  }

  const titles = {
    capture: 'Scan product',
    loading: 'Extracting label',
    analyzing: 'Analyzing ingredients',
    verify: 'Verify label',
    results: 'Analysis results',
    family: 'Family members',
    auth: 'Account',
  }

  const canGoBack = !['home', 'loading', 'analyzing'].includes(view)
  function handleBack() {
    if (view === 'results') setView('verify')
    else goHome()
  }

  return (
    <div className="min-h-dvh bg-page text-ink">
      <Header
        title={titles[view]}
        user={user}
        onBack={canGoBack ? handleBack : null}
        onHome={goHome}
        onAccount={() => {
          setReturnView(view)
          setView('auth')
        }}
        onSignOut={handleSignOut}
      />
      <main>
        {view === 'home' ? (
          <HomeView
            isGuest={!user}
            onScan={() => setView('capture')}
            onFamily={() => setView('family')}
          />
        ) : null}

        {view === 'capture' ? (
          <CaptureView
            photos={photos}
            onSetPhoto={handleSetPhoto}
            onBackHome={goHome}
            onExtract={runExtraction}
          />
        ) : null}

        {view === 'loading' ? (
          <LoadingView
            status={requestError ? 'error' : 'loading'}
            error={requestError}
            onCancel={handleCancelRequest}
            onRetry={runExtraction}
            onBack={() => {
              setRequestError(null)
              setView('capture')
            }}
          />
        ) : null}

        {view === 'analyzing' ? (
          <LoadingView
            analyzing
            status={requestError ? 'error' : 'loading'}
            error={requestError}
            onCancel={handleCancelRequest}
            onRetry={() => confirmedLabel && runAnalysis(confirmedLabel)}
            onBack={() => {
              setRequestError(null)
              setView('verify')
            }}
          />
        ) : null}

        {view === 'verify' && originalExtraction ? (
          <VerifyView
            photos={photos}
            original={confirmedLabel ?? originalExtraction}
            onReplacePhotos={() => setView('capture')}
            onConfirm={runAnalysis}
          />
        ) : null}

        {view === 'results' && analysisResult ? (
          <ResultsView
            insights={insights}
            photos={photos}
            confirmedLabel={confirmedLabel}
            analysis={analysisResult}
            user={user}
            familyProfiles={familyProfiles}
            guestProfile={guestProfile}
            personalization={personalization}
            personalLoading={personalLoading}
            personalError={personalError}
            onRunGuestPersonalization={profile => {
              setGuestProfile(profile)
              runPersonalization(confirmedLabel, analysisResult, [profile])
            }}
            onRerunFamilyPersonalization={() => runPersonalization(confirmedLabel, analysisResult, familyProfiles)}
            onManageFamily={() => setView('family')}
            onScanAgain={() => {
              resetScan()
              setView('capture')
            }}
          />
        ) : null}

        {view === 'family' ? (
          <FamilyView
            key={user?.id}
            user={user}
            profiles={familyProfiles}
            loading={familyLoading}
            onSignIn={() => {
              setReturnView('family')
              setView('auth')
            }}
            onCreate={createFamilyProfile}
            onUpdate={updateFamilyProfile}
            onDelete={deleteFamilyProfile}
          />
        ) : null}

        {view === 'auth' ? (
          <AuthView
            onSuccess={() => setView(returnView === 'auth' ? 'home' : returnView)}
            onGuest={() => setView(returnView === 'auth' ? 'home' : returnView)}
          />
        ) : null}
      </main>
    </div>
  )
}

createRoot(document.getElementById('root')).render(<App />)
