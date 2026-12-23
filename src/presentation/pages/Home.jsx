import { useRef, useEffect, useState, useCallback } from 'react'
import { Link } from 'react-router-dom'
import FamilyCarousel from '../components/FamilyCarousel'
import Reveal from '../components/Reveal'
import Seo from '../components/Seo'
import '../styles/home-redesign.css'
import { useCategories } from '../../application/catalog/CategoriesContext'
import { ROOT } from '../../domain/catalog/categoryTree'
import { PROJECTS } from '../../domain/showcase/proyectos'
import { canonicalFor, breadcrumbJsonLd } from '../../domain/site/site'
import ArrowIcon from '../components/ArrowIcon'

const heroFeatures = [
  'Calidad profesional',
  'Soluciones para proyectos',
  'Soporte técnico',
]

const homeServices = [
  {
    id: 'asesoramiento',
    tab: 'Asesoramiento técnico',
    title: 'Asesoramiento técnico',
    intro: 'Analizamos las necesidades del espacio y del proyecto para definir la solución de iluminación más adecuada.',
    details: ['Análisis de necesidades y planos', 'Revisión de normativa y eficiencia', 'Definición de soluciones y presupuesto'],
    image: 'images/asesoramiento.png',
    imageAlt: 'Asesoramiento técnico para un proyecto de iluminación',
  },
  {
    id: 'estudios-luminicos',
    tab: 'Estudios lumínicos',
    title: 'Diseño de iluminación',
    intro: 'Estudiamos la distribución, los niveles de luz y la integración de las soluciones en cada espacio.',
    details: ['Distribución de luminarias', 'Cálculos y niveles de iluminación', 'Integración con arquitectura e interiorismo'],
    image: 'images/imagen-3d.png',
    imageAlt: 'Estudio y diseño de iluminación',
  },
  {
    id: 'suministro',
    tab: 'Suministro y preparación a medida',
    title: 'Suministro profesional',
    intro: 'Seleccionamos y suministramos luminarias, componentes y sistemas adaptados a las necesidades del proyecto.',
    details: ['Selección de luminarias y componentes', 'Preparación de pedidos profesionales', 'Coordinación de suministro y plazos'],
    image: 'images/foto-halopack.png',
    imageAlt: 'Componentes y soluciones LED profesionales',
  },
  {
    id: 'control',
    tab: 'Control, regulación y puesta en marcha',
    title: 'Sistemas inteligentes',
    intro: 'Configuramos, programamos y comprobamos sistemas de control y regulación para que la instalación quede lista para su uso.',
    details: ['Definición de sistemas de control', 'Programación de escenas y regulación', 'Pruebas de funcionamiento y ajuste final'],
    image: 'images/puesta_en_marcha.png',
    imageAlt: 'Puesta en marcha de una instalación de iluminación',
  },
]

const HOME_PROJECT_SLUGS = [
  'centro-cultural-antonio-lopez',
  'chalet-en-pozuelo-de-alarcon',
  'centro-comercial-madrid-sur',
]

export default function Home({ analytics }) {
  const { categories, getCategory, getChildren } = useCategories()
  const flagged = categories.filter((category) => category.showInHome).sort((a, b) => (a.homeOrder ?? 999) - (b.homeOrder ?? 999))
  const source = flagged.length ? flagged : getChildren(ROOT.slug)
  const families = source.map((category) => ({ slug: category.slug, name: category.name }))
  const getCatImage = (slug) => getCategory(slug)?.image || 'images/placeholder.svg'
  const projects = HOME_PROJECT_SLUGS.map((slug) => PROJECTS.find((p) => p.slug === slug)).filter(Boolean)
  const videoRef = useRef(null)
  const [openHomeService, setOpenHomeService] = useState(0)
  const [projectIndex, setProjectIndex] = useState(0)
  const [projectFading, setProjectFading] = useState(false)
  const [projectsHovered, setProjectsHovered] = useState(false)
  const projectFadeTimerRef = useRef(null)

  const changeProject = useCallback((direction) => {
    if (projects.length < 2) return
    if (projectFadeTimerRef.current) window.clearTimeout(projectFadeTimerRef.current)
    setProjectFading(true)
    projectFadeTimerRef.current = window.setTimeout(() => {
      setProjectIndex((current) => (current + direction + projects.length) % projects.length)
      setProjectFading(false)
      projectFadeTimerRef.current = null
    }, 350)
  }, [projects.length])

  useEffect(() => {
    if (projectsHovered || projects.length < 2) return undefined
    const timer = window.setInterval(() => changeProject(1), 6000)
    return () => window.clearInterval(timer)
  }, [changeProject, projects.length, projectsHovered])

  useEffect(() => () => {
    if (projectFadeTimerRef.current) window.clearTimeout(projectFadeTimerRef.current)
  }, [])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) video.play()?.catch(() => {})
          else video.pause()
        })
      },
      { threshold: 0.2 }
    )
    observer.observe(video)
    return () => observer.disconnect()
  }, [])

  return (
    <div className="home">
      <Seo
        title="Iluminación LED profesional para grandes proyectos"
        description="Boralba Lighting: iluminación LED profesional para arquitectura, retail, hostelería y espacios públicos. +30 años, asesoramiento, diseño, Tridonic, HALOPACK y puesta en marcha en Getafe, Madrid."
        path="/"
        jsonLd={breadcrumbJsonLd([{ name: 'Home', url: canonicalFor('/') }])}
      />
      {/* ============ CONTENT SECTIONS ============ */}
      <div className="home-sections">

      {/* ============ 1 · HERO ============ */}
      <section className="home-hero">
        <div className="home-hero-media" aria-hidden="true">
          <video
            ref={videoRef}
            src="images/video-tira.mp4"
            poster="images/tira-3d.jpg"
            muted
            loop
            playsInline
            preload="metadata"
          />
        </div>
        <div className="home-hero-copy">
          <Reveal>
            <h1>
              <span>La luz da forma</span>
              <em>a tus proyectos.</em>
            </h1>
            <p className="home-hero-sub">
              Iluminación LED técnica y arquitectónica con componentes, sistemas y soluciones para proyectos profesionales.
            </p>
          </Reveal>
          <Reveal delay={120} className="home-hero-buttons-reveal">
            <div className="home-hero-actions">
              <Link to="/productos" className="home-btn home-btn--red">Explorar productos <ArrowIcon direction="up-right" /></Link>
            </div>
          </Reveal>
        </div>
        <div className="home-hero-values">
          {heroFeatures.map((feature) => (
            <span className="home-hero-value" key={feature}>
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M3 8.5 6.5 12 13 4.5" /></svg>
              {feature}
            </span>
          ))}
        </div>
      </section>

        {/* ============ 2 · NUESTROS PRODUCTOS ============ */}
        <section className="home-section home-section--products">
        <div className="container">
          <div className="home-products-layout">
            <div className="home-products-intro">
              <Reveal>
                <h2>Nuestros productos</h2>
                <p className="home-products-description">Componentes y soluciones LED para profesionales.</p>
              </Reveal>
              <Reveal delay={100}>
              <Link to="/productos" className="home-sec-link">Ver todos los productos <ArrowIcon direction="up-right" /></Link>
              </Reveal>
            </div>
            <Reveal delay={150}>
              <FamilyCarousel families={families} getCatImage={getCatImage} />
            </Reveal>
          </div>
        </div>
      </section>

      {/* ============ 3 · PARTNER TRIDONIC ============ */}
      <section className="home-section home-section--tridonic">
        <div className="container">
          <div className="home-tridonic-editorial">
            <div className="home-tridonic-photo">
              <img src="images/tridonic.png" alt="Instalación de iluminación y sistemas de control Tridonic" loading="lazy" width="1000" height="700" />
              <span>Control y regulación</span>
            </div>
            <Link to="/servicios" className="home-tridonic-statement">
              <span>Precisamente,</span>
              <em>luz.</em>
              <span className="home-tridonic-arrow" aria-hidden="true"><ArrowIcon direction="up-right" /></span>
            </Link>
            <div className="home-tridonic-brand">
              <img src="images/logo-tridonic.png" alt="TRIDONIC" loading="lazy" width="430" height="144" />
              <h2>Somos partner tecnológico de Tridonic</h2>
              <p>Alimentación, regulación y control.</p>
              <Link to="/servicios">Conocer la colaboración <ArrowIcon direction="up-right" /></Link>
            </div>
          </div>
        </div>
      </section>

      {/* ============ 4 · PROYECTOS E INSPIRACIÓN ============ */}
      <section className="home-section home-section--projects">
        <div className="projects-content">
          <div className="projects-text">
            <Reveal delay={0}>
              <h2>Proyectos e inspiración</h2>
              <p className="home-sec-sub">Aplicaciones reales de nuestras soluciones de iluminación en arquitectura, interiorismo y espacios públicos.</p>
              <Link to="/proyectos" className="home-projects-more-link">Ver todos los proyectos <span><ArrowIcon /></span></Link>
            </Reveal>
          </div>
          <Reveal delay={80} className="home-projects home-projects--carousel">
            {projects.length > 0 && (() => {
              const project = projects[projectIndex]
              const projectPath = `/proyectos/${project.category}/${project.slug}`
              return (
                <div
                  className="home-project-carousel"
                  onMouseEnter={() => setProjectsHovered(true)}
                  onMouseLeave={() => setProjectsHovered(false)}
                >
                  <div className="home-project-photo">
                    <Link
                      className={`home-project-slide${projectFading ? ' is-fading' : ''}`}
                      to={projectPath}
                      aria-label={`Ver proyecto: ${project.name}`}
                    >
                      <img
                        src={project.images?.[0]}
                        alt={project.name}
                        loading="eager"
                        width="1200"
                        height="800"
                      />
                    </Link>
                    <Link className="home-project-caption" to={projectPath}>
                      {project.name} <ArrowIcon />
                    </Link>
                    <div className="home-project-carousel-controls" aria-label="Navegación de proyectos">
                      <span className="home-project-count" aria-live="off">
                        {String(projectIndex + 1).padStart(2, '0')} / {String(projects.length).padStart(2, '0')}
                      </span>
                      <button type="button" aria-label="Proyecto anterior" onClick={() => changeProject(-1)}><ArrowIcon direction="left" /></button>
                      <button type="button" aria-label="Proyecto siguiente" onClick={() => changeProject(1)}><ArrowIcon /></button>
                    </div>
                  </div>
                </div>
              )
            })()}
          </Reveal>
        </div>
      </section>

      {/* ============ 5 · SERVICIOS + HALOPACK ============ */}
      <section className="home-section home-section--services">
        <div className="container">
          <div className="home-services-editorial">
            <div className="home-services-halopack">
              <div className="home-services-column">
                <header className="home-services-heading">
                  <p className="home-services-eyebrow">Servicios</p>
                  <h2>La precisión detrás de la <em>luz.</em></h2>
                  <p className="home-services-intro">Un equipo técnico que acompaña tu proyecto de principio a fin.</p>
                </header>
                <div className="home-services-accordion" aria-label="Servicios profesionales">
                  {homeServices.map((service, index) => {
                    const isOpen = openHomeService === index
                    const triggerId = `home-service-trigger-${service.id}`
                    const panelId = `home-service-panel-${service.id}`
                    return (
                      <article className={`home-service-accordion-item${isOpen ? ' is-open' : ''}`} key={service.id}>
                        <h3 className="home-service-accordion-heading">
                          <button
                            id={triggerId}
                            type="button"
                            aria-expanded={isOpen}
                            aria-controls={panelId}
                            onClick={() => setOpenHomeService((current) => current === index ? null : index)}
                          >
                            <span>{service.tab}</span>
                            <span className="home-service-accordion-symbol" aria-hidden="true">{isOpen ? '−' : '+'}</span>
                          </button>
                        </h3>
                        <div
                          className="home-service-accordion-panel"
                          id={panelId}
                          role="region"
                          aria-labelledby={triggerId}
                          aria-hidden={!isOpen}
                          inert={!isOpen}
                        >
                          <div className="home-service-accordion-inner">
                            <div className="home-service-accordion-content">
                              <img src={service.image} alt={service.imageAlt} loading="lazy" width="1000" height="700" />
                              <div>
                                <p>{service.intro}</p>
                                <ul>
                                  {service.details.map((detail) => <li key={detail}>{detail}</li>)}
                                </ul>
                                <Link to="/servicios" className="home-services-panel-link">Ver servicio <ArrowIcon direction="up-right" /></Link>
                              </div>
                            </div>
                          </div>
                        </div>
                      </article>
                    )
                  })}
                </div>
              </div>
              <div className="home-halopack-card">
                <img className="home-halopack-photo" src="images/halopack-disenia-tu-luminaria.jpg" alt="Despiece de luminaria a medida diseñada con HALOPACK" loading="lazy" width="2986" height="1280" />
                <div className="home-halopack-editorial-copy">
                  <div className="home-halopack-card-brand">
                    <img src="images/logo-halopack.png" alt="HALOPACK" loading="lazy" width="300" height="100" />
                  </div>
                  <h3 className="home-halopack-heading">Diseña tu propia luminaria.</h3>
                  <p className="home-halopack-sub">Elige acabados, óptica y potencia a medida.</p>
                  <div className="home-halopack-card-copy">
                    <Link to="/disena-tu-luminaria">Configurar HALOPACK <ArrowIcon direction="up-right" /></Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ============ 7 · CATÁLOGO DE PRODUCTOS ============ */}
      <section className="home-section home-section--resources">
        <div className="container">
          <div className="home-resources">
            <Reveal className="home-resources-content">
              <div className="home-resources-copy">
                <h2 className="home-resources-title">Catálogo general</h2>
                <p className="home-resources-sub">Consulta nuestras gamas y especificaciones técnicas.</p>
              </div>
              <Link to="/productos" className="home-resources-link">Consultar catálogo <ArrowIcon direction="up-right" /></Link>
            </Reveal>
          </div>
        </div>
      </section>

      </div>

      {/* ============ 8 · CTA FINAL ============ */}
      <section className="home-cta">
        <Reveal>
          <div className="home-cta-layout">
            <div className="home-cta-copy">
              <h2>La experiencia<br />ilumina el <em>camino.</em></h2>
              <p>Más de 30 años en iluminación profesional.</p>
            </div>
            <div className="home-cta-contact">
              <h3>Hablemos de tu próximo proyecto <ArrowIcon direction="up-right" /></h3>
              <Link to="/contacto">Cuéntanos tu proyecto <ArrowIcon direction="up-right" /></Link>
              <a href="tel:+34918707113" onClick={() => analytics?.track('click_phone', { location: 'home' })}>(34) 91 870 71 13</a>
            </div>
          </div>
        </Reveal>
      </section>
    </div>
  )
}
