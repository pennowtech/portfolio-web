import React from 'react';
import SettingsModal from './SettingsModal';

// Kept for call sites (the Article Studio toolbar) that jump straight to AI
// settings: it is the shared Settings dialog, opened on the AI Provider tab.
// Settings save automatically, so there is no separate onSave.
export const AIConfigModal = ({ isOpen, onClose }) => (
  <SettingsModal isOpen={isOpen} onClose={onClose} initialTab='ai' />
);

export default AIConfigModal;
