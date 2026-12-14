# pr-quality-gates Specification

## Purpose

Proporciona feedback automático y consistente en cada Pull Request dirigido a `main` sobre las pruebas, el build frontend y la validez estructural de OpenSpec.

## Requirements

### Requirement: Los Pull Requests a main ejecutan validaciones
El repositorio SHALL iniciar los controles de calidad para cada Pull Request dirigido a `main` cuando se abra, reabra o actualice con nuevos commits.

#### Scenario: Pull Request abierto o actualizado
- **WHEN** se abre, reabre o actualiza un Pull Request cuyo destino es `main`
- **THEN** se inicia el workflow de validación del Pull Request

### Requirement: La suite backend se ejecuta en cada Pull Request
El workflow SHALL ejecutar la suite completa de pruebas backend y señalar como fallido el control si pytest devuelve un error, incluidas las pruebas existentes de autenticación y autorización.

#### Scenario: Pruebas backend satisfactorias
- **WHEN** pytest termina correctamente para un Pull Request a `main`
- **THEN** el control backend se informa como satisfactorio

#### Scenario: Pruebas backend fallidas
- **WHEN** pytest termina con error para un Pull Request a `main`
- **THEN** el control backend se informa como fallido

### Requirement: La suite frontend se ejecuta en cada Pull Request
El workflow SHALL ejecutar la suite frontend completa con configuración CI y señalar como fallido el control si la suite falla, incluidas las pruebas existentes de autenticación y autorización.

#### Scenario: Pruebas frontend satisfactorias
- **WHEN** la suite frontend termina correctamente para un Pull Request a `main`
- **THEN** el control frontend se informa como satisfactorio sin exigir un recuento fijo de pruebas

#### Scenario: Pruebas frontend fallidas
- **WHEN** una prueba frontend falla para un Pull Request a `main`
- **THEN** el control frontend se informa como fallido

### Requirement: El build frontend se valida en cada Pull Request
El workflow SHALL ejecutar el build frontend y señalar como fallido el control si el comando de build termina con error.

#### Scenario: Build frontend satisfactorio
- **WHEN** el build frontend termina correctamente para un Pull Request a `main`
- **THEN** el control de build se informa como satisfactorio

#### Scenario: Build frontend fallido
- **WHEN** el build frontend termina con error para un Pull Request a `main`
- **THEN** el control de build se informa como fallido

### Requirement: OpenSpec se valida en modo estricto
El workflow SHALL ejecutar la validación strict de todos los elementos OpenSpec y señalar como fallido el control cuando el validador encuentre errores.

#### Scenario: OpenSpec válido
- **WHEN** `openspec validate --all --strict` termina correctamente
- **THEN** el control OpenSpec se informa como satisfactorio

#### Scenario: OpenSpec inválido
- **WHEN** `openspec validate --all --strict` termina con error
- **THEN** el control OpenSpec se informa como fallido

### Requirement: La cobertura se registra sin umbral obligatorio
El workflow SHALL conservar o publicar informes de cobertura cuando las herramientas de pruebas ya configuradas puedan generarlos, sin exigir un umbral mínimo.

#### Scenario: Las herramientas producen cobertura
- **WHEN** una suite genera un informe de cobertura con las herramientas configuradas
- **THEN** el informe queda disponible como resultado del workflow

#### Scenario: No hay soporte de cobertura configurado
- **WHEN** las herramientas configuradas no producen un informe de cobertura
- **THEN** el workflow no falla por la ausencia del informe ni aplica un umbral de cobertura

### Requirement: El análisis estático del backend se valida en cada Pull Request
El workflow SHALL ejecutar el análisis estático del backend con una versión de Ruff fijada y señalar como fallido el control si quedan diagnósticos.

#### Scenario: Backend sin diagnósticos
- **WHEN** Ruff termina sin diagnósticos para un Pull Request a `main`
- **THEN** el control de análisis estático se informa como satisfactorio.

#### Scenario: Backend con diagnósticos
- **WHEN** Ruff encuentra uno o más diagnósticos en un Pull Request a `main`
- **THEN** el control de análisis estático se informa como fallido.

### Requirement: Los recorridos end-to-end de la interfaz se ejecutan en cada Pull Request
El workflow SHALL ejecutar los recorridos end-to-end de la interfaz en escritorio y móvil contra la build frontend, con una API simulada determinista, y señalar como fallido el control si falla algún recorrido.

#### Scenario: Recorridos satisfactorios
- **WHEN** todos los recorridos end-to-end pasan para un Pull Request a `main`
- **THEN** el control end-to-end se informa como satisfactorio

#### Scenario: Recorrido fallido
- **WHEN** un recorrido end-to-end falla o una pantalla presenta desplazamiento horizontal en móvil
- **THEN** el control end-to-end se informa como fallido y conserva las capturas y trazas del fallo como artefacto
