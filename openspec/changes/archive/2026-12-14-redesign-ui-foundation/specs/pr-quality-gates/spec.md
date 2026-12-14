# Spec Delta

## ADDED Requirements

### Requirement: Los recorridos end-to-end de la interfaz se ejecutan en cada Pull Request
El workflow SHALL ejecutar los recorridos end-to-end de la interfaz en escritorio y móvil contra la build frontend, con una API simulada determinista, y señalar como fallido el control si falla algún recorrido.

#### Scenario: Recorridos satisfactorios
- **WHEN** todos los recorridos end-to-end pasan para un Pull Request a `main`
- **THEN** el control end-to-end se informa como satisfactorio

#### Scenario: Recorrido fallido
- **WHEN** un recorrido end-to-end falla o una pantalla presenta desplazamiento horizontal en móvil
- **THEN** el control end-to-end se informa como fallido y conserva las capturas y trazas del fallo como artefacto
