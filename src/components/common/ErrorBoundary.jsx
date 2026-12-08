import { Component } from 'react';
import { ErrorState } from './ui';

export default class ErrorBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  render() { return this.state.error ? <ErrorState error={this.state.error} /> : this.props.children; }
}
