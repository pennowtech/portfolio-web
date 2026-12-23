import { getIssueboardSupabaseAdmin } from './supabaseAdmin';
import { getProjectByKey } from './projectService';
import { CATEGORY_PALETTE, NEUTRAL_CATEGORY_STYLE, categoryColorForName, toCategory } from './categoryModel';

export { CATEGORY_PALETTE, NEUTRAL_CATEGORY_STYLE, categoryColorForName, toCategory };

const CATEGORY_EXISTS_MESSAGE = 'a category with this name already exists in this project';

export const listCategories = async (projectId) => {
  const { data, error } = await getIssueboardSupabaseAdmin()
    .from('issueboard_categories')
    .select('id,name,background_color,text_color')
    .eq('project_id', projectId)
    .order('name');
  if (error) {
    // Backward compatibility before the categories migration is applied.
    if (error.code === '42P01' || /issueboard_categories/i.test(error.message || '')) return [];
    throw error;
  }
  return (data || []).map(toCategory);
};

export const createCategory = async (projectKey, { name, backgroundColor, textColor }, actor) => {
  const project = await getProjectByKey(projectKey);
  if (!project) return null;

  const fallback = categoryColorForName(name);
  const { data, error } = await getIssueboardSupabaseAdmin().rpc('issueboard_create_category', {
    project_id_input: project.id,
    name_input: name,
    background_color_input: backgroundColor || fallback.backgroundColor,
    text_color_input: textColor || fallback.textColor,
    actor_input: actor
  });
  if (error) {
    if (error.message?.includes(CATEGORY_EXISTS_MESSAGE)) {
      const conflictError = new Error(CATEGORY_EXISTS_MESSAGE);
      conflictError.code = 'CATEGORY_EXISTS';
      throw conflictError;
    }
    throw error;
  }
  return toCategory(data);
};

export const updateCategory = async (categoryId, { name, backgroundColor, textColor }, actor) => {
  const { data, error } = await getIssueboardSupabaseAdmin().rpc('issueboard_update_category', {
    category_id_input: categoryId,
    name_input: name,
    background_color_input: backgroundColor,
    text_color_input: textColor,
    actor_input: actor
  });
  if (error) {
    if (error.message === 'Category not found') return null;
    if (error.message?.includes(CATEGORY_EXISTS_MESSAGE)) {
      const conflictError = new Error(CATEGORY_EXISTS_MESSAGE);
      conflictError.code = 'CATEGORY_EXISTS';
      throw conflictError;
    }
    throw error;
  }
  return toCategory(data);
};

export const deleteCategory = async (categoryId, actor) => {
  const { error } = await getIssueboardSupabaseAdmin().rpc('issueboard_delete_category', {
    category_id_input: categoryId,
    actor_input: actor
  });
  if (error) {
    if (error.message === 'Category not found') return false;
    throw error;
  }
  return true;
};

export const setIssueCategory = async (issueId, categoryId) => {
  const { error } = await getIssueboardSupabaseAdmin()
    .from('issueboard_issues')
    .update({ category_id: categoryId || null })
    .eq('id', issueId);
  if (error) {
    if (error.code === '42703' || /category_id/i.test(error.message || '')) return false;
    throw error;
  }
  return true;
};
