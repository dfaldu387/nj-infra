import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode, Suspense, lazy, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router'
import { ApiError } from './lib/api'
import { AuthProvider, ProjectProvider } from './lib/auth'
import { ErrorBoundary } from './ui/ErrorBoundary'
import { FeedbackProvider } from './ui/core'
import './index.css'

const client = new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, refetchOnWindowFocus: false, retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500) } } })
const ErpApp = lazy(() => import('./erp/ErpApp')), SiteLayout = lazy(() => import('./site/SiteLayout')), Home = lazy(() => import('./site/pages/Home'))
const P = (name: string) => lazy(() => import('./site/pages/Pages').then((m) => ({ default: (m as Record<string, ComponentType>)[name] })))
const About = P('About'), Services = P('Services'), ServiceDetail = P('ServiceDetail'), Projects = P('Projects'), ProjectDetail = P('ProjectDetail'), Expertise = P('Expertise'), QualitySafety = P('QualitySafety'), Careers = P('Careers'), News = P('News'), Article = P('Article'), Contact = P('Contact'), NotFound = P('NotFound')
const Erp = () => <AuthProvider><ProjectProvider><FeedbackProvider><ErpApp /></FeedbackProvider></ProjectProvider></AuthProvider>

createRoot(document.getElementById('root')!).render(
  <StrictMode><ErrorBoundary><QueryClientProvider client={client}><BrowserRouter><Suspense fallback={<div className="min-h-dvh bg-navy" />}><Routes>
    <Route path="/erp/*" element={<Erp />} />
    <Route element={<SiteLayout />}>
      <Route index element={<Home />} /><Route path="about" element={<About />} /><Route path="services" element={<Services />} /><Route path="services/:slug" element={<ServiceDetail />} /><Route path="projects" element={<Projects />} /><Route path="projects/:slug" element={<ProjectDetail />} /><Route path="expertise" element={<Expertise />} /><Route path="quality-safety" element={<QualitySafety />} /><Route path="careers" element={<Careers />} /><Route path="news" element={<News />} /><Route path="news/:slug" element={<Article />} /><Route path="contact" element={<Contact />} /><Route path="*" element={<NotFound />} />
    </Route>
  </Routes></Suspense></BrowserRouter></QueryClientProvider></ErrorBoundary></StrictMode>,
)
