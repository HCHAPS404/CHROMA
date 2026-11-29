import { Component, type ErrorInfo, type ReactNode } from 'react'
import { EstadoError } from './ui'

interface Props {
  nombre: string
  children: ReactNode
  /** Cambiar esta clave reinicia el límite (p. ej. al cambiar de pestaña o de corrida). */
  clave?: string
}

interface EstadoLimite {
  error: Error | null
  clave?: string
}

/** Aísla fallos de una pestaña: un error de renderizado no tumba el resto de la app. */
export class LimiteError extends Component<Props, EstadoLimite> {
  override state: EstadoLimite = { error: null, clave: this.props.clave }

  static getDerivedStateFromError(error: Error): Partial<EstadoLimite> {
    return { error }
  }

  static getDerivedStateFromProps(props: Props, estado: EstadoLimite): Partial<EstadoLimite> | null {
    if (props.clave !== estado.clave) return { error: null, clave: props.clave }
    return null
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[${this.props.nombre}]`, error, info.componentStack)
  }

  override render() {
    if (this.state.error) {
      return (
        <div className="flex h-full items-center justify-center">
          <EstadoError
            error={new Error(`Falló «${this.props.nombre}»: ${this.state.error.message}`)}
            alReintentar={() => this.setState({ error: null })}
          />
        </div>
      )
    }
    return this.props.children
  }
}
